import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseClient } from '@/lib/supabase-auth';
import { sendDogMatchAlert, type AlertSendReuse } from '@/lib/email/service';
import { listableForEmail, toEmailDogMatch } from '@/lib/email/alert-matches';
import { toEmailSearch } from '@/lib/email/results-link';
import { dropExcludedBreeds, toExcludedBreeds } from '@/lib/email/excluded-breeds';
import { summarizeCronRun } from '@/lib/email/cron-summary';
import { checkPlanAllowsAlerts, isDueByCadence, normalizeCadence } from '@/lib/email/send-rules';
import { getUserPlan } from '@/lib/stripe/plan-utils';
import { describeErrorForLog, redactEmails } from '@/lib/email/log-safe';
import {
  alertIdempotencyKey,
  claimedButNeverSent,
  hasTimeForAnotherUser,
  isSameEasternDay,
  CONCURRENT_SEND_CODE,
  DUPLICATE_SEND_CODE,
  NETWORK_FAILURE_CODE,
} from '@/lib/email/send-once';
import type { EmailServiceResponse } from '@/lib/email/types';
import { RATE_LIMITS } from '@/lib/email/config';
import { appConfig } from '@/lib/config';
import crypto from 'crypto';
import { describeAiError } from '@/lib/ai-error-log';

// Seconds this function may run. The project is on Vercel Pro with Fluid
// compute, where the default is 300 and the most a function may ask for is 800.
// One user can take about a minute in the worst case (30s listing search, AI
// reasoning, up to three send attempts), so the default would cap a run at a
// handful of slow users.
export const maxDuration = 800;

// Stop starting new users this long before the limit, so a user already in
// progress can finish and the run can log its summary.
const TIME_RESERVE_SECONDS = 120;

/**
 * Shared function to handle cron job execution
 * Used by both GET (Vercel automatic) and POST (manual triggers)
 */
async function handleCronJob(request: NextRequest) {
  try {
    // Verify this is a legitimate cron request
    const authHeader = request.headers.get('authorization');
    
    // Authenticate all requests (GET and POST) using CRON_SECRET.
    // Vercel automatically injects Authorization: Bearer <CRON_SECRET> on cron triggers,
    // so legitimate Vercel cron calls will pass this check.
    const cronSecret = process.env.CRON_SECRET;

    console.log('🔍 Cron auth debug:', {
      vercelEnv: process.env.VERCEL_ENV,
      nodeEnv: process.env.NODE_ENV,
      hasCronSecret: !!cronSecret,
      authHeaderPresent: !!authHeader,
    });

    if (!cronSecret) {
      console.error('❌ CRON_SECRET environment variable is not set');
      return NextResponse.json(
        { error: 'Server misconfiguration: CRON_SECRET not set' },
        { status: 500 }
      );
    }

    if (!isValidCronAuth(authHeader, cronSecret)) {
      console.error('❌ Invalid cron authentication attempt');
      return NextResponse.json(
        { error: 'Unauthorized' },
        { status: 401 }
      );
    }

    console.log('✅ Cron authentication verified');

    
    console.log('🔄 Starting email alerts cron job...');
    
    // Taken before any per-user work, so the time check below counts the user
    // lookups too.
    const runStartedAt = new Date();
    const client = getSupabaseClient();
    
    // First, let's check if we can query alert_settings at all
    console.log('🔍 Checking alert_settings table...');
    
    // Get all users with enabled email alerts
    // Use service role client to bypass RLS
    // First, get alert_settings without join to see all records
    const { data: alertSettingsRaw, error: alertSettingsError } = await client
      .from('alert_settings' as any)
      .select('*')
      .eq('enabled', true);

    if (alertSettingsError) {
      console.error('❌ Error fetching alert settings:', describeErrorForLog(alertSettingsError));
      return NextResponse.json(
        { error: 'Failed to fetch alert settings', details: alertSettingsError.message },
        { status: 500 }
      );
    }

    console.log('🔍 Raw alert_settings (enabled=true):', {
      count: alertSettingsRaw?.length || 0,
      user_ids: alertSettingsRaw?.map((as: any) => as.user_id) || []
    });

    if (!alertSettingsRaw || alertSettingsRaw.length === 0) {
      console.log('ℹ️ No alert_settings with enabled=true found');
      // Check all alert_settings for debugging
      const { data: allAlertSettings } = await client
        .from('alert_settings' as any)
        .select('user_id, enabled, cadence')
        .limit(10);
      console.log('🔍 All alert_settings (first 10):', allAlertSettings);
      return NextResponse.json({
        message: 'No users with enabled email alerts',
        processed: 0,
        sent: 0,
        errors: 0,
        debug: { totalAlertSettings: allAlertSettings?.length || 0 }
      });
    }

    // Now fetch users for each alert_setting
    // Filter out any alert_settings where the user doesn't exist
    const alertSettings: Array<any> = [];
    for (const alertSetting of alertSettingsRaw) {
      const { data: user, error: userError } = await client
        .from('users' as any)
        .select('email, name')
        .eq('id', alertSetting.user_id)
        .single();

      if (userError || !user) {
        console.warn(`⚠️ User not found for alert_setting user_id: ${alertSetting.user_id}`, userError ? describeErrorForLog(userError).message : '');
        continue;
      }

      alertSettings.push({
        ...alertSetting,
        users: user
      });
    }

    console.log('🔍 Alert settings with users:', {
      alertSettingsCount: alertSettings.length,
      alertSettings: alertSettings.map((as: any) => ({
        user_id: as.user_id,
        enabled: as.enabled,
        hasUser: !!as.users,
      }))
    });

    if (!alertSettings || alertSettings.length === 0) {
      console.log('ℹ️ No users with enabled email alerts found (after user lookup)');
      return NextResponse.json({
        message: 'No users with enabled email alerts',
        processed: 0,
        sent: 0,
        errors: 0,
        debug: {
          rawAlertSettingsCount: alertSettingsRaw?.length || 0,
          alertSettingsWithUsers: 0
        }
      });
    }

    console.log(`📧 Processing ${alertSettings.length} users with enabled alerts`);

    let processed = 0;
    let sent = 0;
    let errors = 0;
    const results: Array<{
      user: string;
      status: string;
      reason?: string;
      error?: string;
      matchesCount?: number;
      messageId?: string;
    }> = [];

    // Process each user with individual error handling
    for (const alertSetting of alertSettings) {
      const userEmail = (alertSetting as any).users?.email;
      // Logs and the response body identify users by id only: no email addresses in logs.
      const userRef = String((alertSetting as any).user_id);
      if (!userEmail) {
        console.error(`❌ Alert setting for user ${userRef} has no email address`);
        errors++;
        results.push({
          user: userRef,
          status: 'error',
          error: 'Missing user email in alert setting',
        });
        continue;
      }

      // Stop starting users when the time allowed for this function is nearly
      // used up. Each one left is reported, so the run fails loudly instead of
      // being cut off mid-send with no summary. Nothing has been claimed or sent
      // for them, so their dogs are still new on their next due run: the next
      // day for a daily subscriber, the next Monday for a weekly one.
      if (!hasTimeForAnotherUser(runStartedAt.getTime(), Date.now(), maxDuration, TIME_RESERVE_SECONDS)) {
        console.error(`❌ Out of time before reaching user ${userRef}; left for their next due run`);
        errors++;
        results.push({
          user: userRef,
          status: 'not_reached',
          error: 'The run ran out of time before reaching this user',
        });
        continue;
      }

      // Set once the send has been claimed in alert_settings; cleared when the
      // claim should stand. See the claim-before-send comment below.
      const claim: AlertClaim = { release: null };

      try {
        processed++;
        const user = (alertSetting as any).users;

        // Make a missed alert visible. If alert_settings says an alert went out
        // but email_events has no alert_sent row for it, an earlier run recorded
        // dogs as sent and never emailed them (the function died between the
        // claim and the send, or a failed send could not be undone). Counted as
        // an error; the user is still processed for today's dogs.
        const lastSentAtUtc: string | null = (alertSetting as any).last_sent_at_utc ?? null;
        if (lastSentAtUtc) {
          const latestSend = await readLatestAlertSent(client, (alertSetting as any).user_id);
          if (!latestSend.ok) {
            console.warn(`⚠️ Could not check for a missed alert for user ${userRef}:`, latestSend.error);
          } else if (claimedButNeverSent(lastSentAtUtc, latestSend.createdAt, runStartedAt)) {
            console.error(`❌ User ${userRef} has an alert recorded as sent at ${lastSentAtUtc} with no matching send; those dogs were never emailed`);
            errors++;
            results.push({
              user: userRef,
              status: 'claimed_never_sent',
              error: 'An alert was recorded as sent but no email was sent for it',
            });
          }
        }

        // Alerts are a Pro feature. The settings API refuses to enable them for a
        // free user, but a user who later downgrades keeps enabled = true, so the
        // plan is checked again at send time.
        const planCheck = checkPlanAllowsAlerts(await getUserPlan(userRef));
        if (!planCheck.allowed) {
          if (planCheck.reason === 'plan_unknown') {
            console.error(`❌ Could not read the plan for user ${userRef}; not sending`);
            errors++;
            results.push({
              user: userRef,
              status: 'error',
              error: 'Could not determine plan',
            });
          } else {
            console.log(`ℹ️ User ${userRef} is not on Pro; skipping`);
            results.push({
              user: userRef,
              status: 'not_pro',
              reason: 'Email alerts are a Pro feature',
            });
          }
          continue;
        }

        // Weekly subscribers are only emailed on Monday (US Eastern).
        const cadence = normalizeCadence((alertSetting as any).cadence);
        if (!isDueByCadence(cadence, new Date())) {
          console.log(`ℹ️ User ${userRef} is on a weekly cadence and today is not the send day; skipping`);
          results.push({
            user: userRef,
            status: 'not_due',
            reason: 'Weekly alerts are sent on Mondays',
          });
          continue;
        }

        // Fetch preferences for this user (no FK join dependency)
        const { data: prefs, error: prefsError } = await (client as any)
          .from('preferences')
          .select('*')
          .eq('user_id', (alertSetting as any).user_id)
          .single();

        if (prefsError || !prefs) {
          console.log(`ℹ️ No preferences found for user ${userRef}:`, prefsError ? describeErrorForLog(prefsError).message : 'No data');
          results.push({
            user: userRef,
            status: 'no_prefs',
            reason: prefsError?.message || 'No preferences found for user',
          });
          continue;
        }

        const preferences = prefs as any;
        
        console.log(`👤 Processing user ${userRef}`);

        // One alert per user per US Eastern day: the same day the idempotency
        // key and the Monday rule use. Comparing against server midnight (UTC)
        // let a run on the same Eastern evening claim new dogs and then be
        // refused by Resend as a repeat, so those dogs were never emailed.
        const lastSent = lastSentAtUtc ? new Date(lastSentAtUtc) : null;
        if (lastSent && !Number.isNaN(lastSent.getTime()) && isSameEasternDay(lastSent, runStartedAt)) {
          console.log(`⏰ Email already sent today for user ${userRef}`);
          results.push({
            user: userRef,
            status: 'already_sent_today',
            reason: 'Email already sent today',
          });
          continue;
        }

        // Check if user is paused
        if ((alertSetting as any).paused_until && new Date((alertSetting as any).paused_until) > new Date()) {
          console.log(`⏸️ User ${userRef} is paused until ${(alertSetting as any).paused_until}`);
          results.push({
            user: userRef,
            status: 'paused',
            reason: 'User has paused alerts',
          });
          continue;
        }

        // Convert preferences to search parameters
        const searchParams = convertPreferencesToSearchParams(preferences);
        
        // Search for dogs via internal Next.js API route (single hop on Vercel)
        console.log(`🔍 Searching for dogs for user ${userRef}...`);
        let dogsResponse: any;
        try {
          // Construct base URL for server-side fetch
          let baseUrl = appConfig.publicBaseUrl;
          if (!baseUrl) {
            if (process.env.VERCEL_URL) {
              baseUrl = `https://${process.env.VERCEL_URL}`;
            } else if (process.env.NODE_ENV === 'production') {
              baseUrl = 'https://dogyenta.com';
            } else {
              baseUrl = 'http://localhost:3000';
            }
          }

          const queryParams = new URLSearchParams();
          if (searchParams.zip) queryParams.append('zip', searchParams.zip);
          if (searchParams.radius) queryParams.append('radius', searchParams.radius.toString());
          if (searchParams.age && Array.isArray(searchParams.age) && searchParams.age.length > 0) {
            queryParams.append('age', searchParams.age.join(','));
          }
          if (searchParams.size && Array.isArray(searchParams.size) && searchParams.size.length > 0) {
            queryParams.append('size', searchParams.size.join(','));
          }
          if (searchParams.includeBreeds && Array.isArray(searchParams.includeBreeds) && searchParams.includeBreeds.length > 0) {
            queryParams.append('breed', searchParams.includeBreeds.join(','));
          }
          queryParams.append('sort', searchParams.sort || 'freshness');
          queryParams.append('limit', (searchParams.limit || 20).toString()); // cap inside route too

          const apiUrl = `${baseUrl}/api/dogs?${queryParams.toString()}`;
          console.log('📡 Calling internal API route /api/dogs');

          // Single attempt with 30s timeout (internal route has its own retry/limits)
          const controller = new AbortController();
          const timeoutId = setTimeout(() => controller.abort(), 30000);
          const response = await fetch(apiUrl, { cache: 'no-store', signal: controller.signal });
          clearTimeout(timeoutId);

          if (!response.ok) {
            const errText = await response.text().catch(() => '');
            throw new Error(`Internal API error: ${response.status} ${response.statusText}${errText ? ` - ${errText.substring(0, 120)}` : ''}`);
          }

          const data = await response.json();
          dogsResponse = {
            dogs: data.items || [],
            total: data.total || 0,
          };
        } catch (searchError) {
          console.error(`❌ Dog search failed for user ${userRef}:`, describeErrorForLog(searchError));
          errors++;
          results.push({
            user: userRef,
            status: 'error',
            error: `Dog search failed: ${searchError instanceof Error ? searchError.message : 'Unknown error'}`,
          });
          continue;
        }
        
        if (!dogsResponse.dogs || dogsResponse.dogs.length === 0) {
          console.log(`ℹ️ No dogs found for user ${userRef}`);
          results.push({
            user: userRef,
            status: 'no_matches',
            reason: 'No dogs found matching preferences',
          });
          continue;
        }

        // Calculate matches_found_total: dogs that are new or updated since last_sent_at
        const lastSentAt = (alertSetting as any).last_sent_at_utc 
          ? new Date((alertSetting as any).last_sent_at_utc) 
          : null;
        
        // If no last_sent_at, use last 7 days as cutoff
        const cutoffDate = lastSentAt || new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
        
        const lastSeenIds = (alertSetting as any).last_seen_ids || [];
        
        // Filter dogs that are new or updated since last send
        // New: not in last_seen_ids
        // Updated: published_at > cutoffDate (if available)
        // Drop excluded breeds first, before anything is counted, chosen or recorded.
        // An excluded dog is then never emailed and never marked as seen, so it can
        // still arrive as new if the subscriber later removes the exclusion.
        const excludedBreeds = toExcludedBreeds((preferences as any)?.exclude_breeds);
        const allowedDogs = dropExcludedBreeds(dogsResponse.dogs as any[], excludedBreeds);
        if (allowedDogs.length < dogsResponse.dogs.length) {
          console.log(`ℹ️ Dropped ${dogsResponse.dogs.length - allowedDogs.length} dog(s) of excluded breeds for user ${userRef}`);
        }

        const newOrUpdatedDogs = allowedDogs.filter((dog: any) => {
          const isNew = !lastSeenIds.includes(dog.id);
          const isUpdated = dog.published_at && new Date(dog.published_at) > cutoffDate;
          return isNew || isUpdated;
        });
        
        // De-dupe by source ID (dog.id)
        // Last check before sending: every dog names its organisation, and none is from
        // one that asked to be removed. Done before counting, so a user whose only new
        // dogs are dropped gets no email rather than an empty one.
        const uniqueDogs = listableForEmail(
          Array.from(new Map(newOrUpdatedDogs.map((dog: any) => [dog.id, dog])).values()),
        );
        
        const matchesFoundTotal = uniqueDogs.length;

        // Skip send if no matches found
        if (matchesFoundTotal === 0) {
          console.log(`ℹ️ No new or updated dogs found for user ${userRef} since last send`);
          results.push({
            user: userRef,
            status: 'no_new_matches',
            reason: 'No new or updated dogs since last alert',
          });
          continue;
        }
        
        // Use the unique dogs for email
        const newDogs = uniqueDogs;

        // Limit number of dogs per email
        const maxDogs = 5; // Could be configurable per user
        const dogsToSend = newDogs.slice(0, maxDogs);

        // Fetch AI reasoning for dogs (with timeout/error handling)
        console.log(`🤖 Fetching AI reasoning for ${dogsToSend.length} dogs for user ${userRef}...`);
        let aiReasons: Record<string, string> = {};
        try {
          const { fetchAIReasoningForDogs } = await import('@/lib/email/service');
          aiReasons = await fetchAIReasoningForDogs((alertSetting as any).user_id, dogsToSend, preferences).catch((err) => {
            console.warn(`⚠️ AI reasoning fetch failed for user ${userRef}, continuing with fallback:`, JSON.stringify(describeAiError(err)));
            return {};
          });
        } catch (importError) {
          console.warn(`⚠️ Failed to import fetchAIReasoningForDogs for user ${userRef}:`, JSON.stringify(describeAiError(importError)));
        }

        // Convert dogs to email format (normalized Dog -> template)
        const emailMatches = dogsToSend.map((dog: any) => {
          const dogIdStr = String(dog.id);
          const aiReason = aiReasons[dogIdStr] || '';
          return toEmailDogMatch(dog, aiReason);
        });
        // One line with a count, not one per dog.
        const withoutReason = emailMatches.filter((match) => !match.reasons?.primary150).length;
        if (withoutReason > 0) {
          console.log(`⚠️ ${withoutReason} of ${emailMatches.length} dogs have no AI reason for user ${userRef}; the reason box is left out for them`);
        }

        // Send email alert with retry logic
        console.log(`📧 Sending email alert to user ${userRef} with ${emailMatches.length} matches`);
        
        // Normalize zipCodes - handle both location string and zip_codes array
        let zipCodes: string[] = [];
        if (preferences.zip_codes && Array.isArray(preferences.zip_codes) && preferences.zip_codes.length > 0) {
          zipCodes = preferences.zip_codes;
        } else if (preferences.location) {
          zipCodes = [preferences.location];
        } else {
          zipCodes = ['Unknown'];
        }

        // Generate unsubscribe token for email footer
        const { signUnsubToken } = await import('@/lib/tokens');
        const unsubscribeToken = signUnsubToken({
          sub: userEmail,
          scope: 'alerts+unsubscribe',
          jti: `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`,
        });
        
        // Claim before sending. The claim records these dogs as seen and today as
        // sent, so if anything after this point fails to be recorded, the same
        // dogs cannot go out again tomorrow and every day after. If the claim
        // itself cannot be written, nothing is sent: the dogs stay new and go
        // out on a later run. A failed send releases the claim.
        const previousState = {
          last_sent_at_utc: (alertSetting as any).last_sent_at_utc ?? null,
          last_seen_ids: lastSeenIds,
        };
        const newLastSeenIds = [
          ...lastSeenIds,
          ...dogsToSend.map((dog: any) => dog.id)
        ].slice(-100); // Keep only last 100 IDs

        const claimed = await writeAlertState(client, (alertSetting as any).user_id, {
          last_sent_at_utc: new Date().toISOString(),
          last_seen_ids: newLastSeenIds,
        });
        if (!claimed.ok) {
          console.error(`❌ Could not record the send for user ${userRef}; not sending:`, claimed.error);
          errors++;
          results.push({
            user: userRef,
            status: 'claim_failed',
            error: 'Could not save last_sent_at_utc and last_seen_ids before sending; nothing was sent',
          });
          continue;
        }
        claim.release = () => writeAlertState(client, (alertSetting as any).user_id, previousState);

        const emailResult = await sendEmailWithRetry({
          user: {
            id: (alertSetting as any).user_id,
            name: user.name || 'Dog Lover',
            email: userEmail,
          },
          preferences: {
            zipCodes,
            radiusMi: preferences.radius || preferences.radius_mi || 50,
            frequency: cadence,
            // Spread all other preference fields for email template
            ...preferences,
            // The search this run made, so links in the email open the same area.
            search: toEmailSearch({ ...searchParams, excludeBreeds: excludedBreeds }),
          },
          matches: emailMatches,
          unsubscribeUrl: `${appConfig.publicBaseUrl || 'https://dogyenta.com'}/unsubscribe?token=${encodeURIComponent(unsubscribeToken)}`,
          dashboardUrl: `${appConfig.publicBaseUrl || 'https://dogyenta.com'}/profile`,
          totalMatches: matchesFoundTotal, // Use calculated matches_found_total
          generatedAt: new Date().toISOString(),
        }, { idempotencyKey: alertIdempotencyKey(userRef, runStartedAt), reuse: {} });

        if (emailResult.success) {
          claim.release = null;
          sent++;
          results.push({
            user: userRef,
            status: 'sent',
            matchesCount: emailMatches.length,
            messageId: emailResult.messageId,
          });
        } else if (emailResult.outcomeUnknown) {
          // Whether an email went out is not known. The claim is kept, because
          // sending these dogs again tomorrow could be a second delivery, and
          // the run is reported as failed so someone looks.
          claim.release = null;
          errors++;
          console.error(`❌ Could not confirm whether the alert for user ${userRef} was delivered; not sent again`);
          results.push({
            user: userRef,
            status: 'send_outcome_unknown',
            error: emailResult.error ? redactEmails(String(emailResult.error)) : 'Delivery could not be confirmed',
            matchesCount: emailMatches.length,
          });
        } else if (emailResult.duplicate) {
          // Resend refused the first attempt of this run as a repeat: an email
          // under today's key for this user has already gone out. The claim is
          // kept. Not counted as sent, and not an error.
          claim.release = null;
          console.warn(`⚠️ Alert for user ${userRef} was already sent under today's key; not sent again`);
          results.push({
            user: userRef,
            status: 'duplicate_suppressed',
            reason: 'An alert under the same idempotency key was already sent in the last 24 hours',
            matchesCount: emailMatches.length,
          });
        } else {
          errors++;
          const released = await releaseClaim(claim, userRef);
          results.push({
            user: userRef,
            status: released ? 'error' : 'error_claim_not_released',
            error: emailResult.error ? redactEmails(String(emailResult.error)) : undefined,
          });
        }

      } catch (error) {
        errors++;
        console.error(`❌ Error processing user ${userRef}:`, describeErrorForLog(error));
        // If the failure came after the claim was written, undo it so these
        // dogs are still new on the next run.
        const released = await releaseClaim(claim, userRef);
        results.push({
          user: userRef,
          status: released ? 'error' : 'error_claim_not_released',
          error: describeErrorForLog(error).message,
        });
      }
    }

    // One structured line per run, with counts only, so a run can be checked from the logs.
    const summary = summarizeCronRun({ processed, sent, errors, results });
    if (summary.ok) {
      console.log('✅ email-alerts cron summary', JSON.stringify(summary));
    } else {
      console.error('❌ email-alerts cron summary', JSON.stringify(summary));
    }

    // A run in which any user's alert failed is a failed run. Returning 200 here is
    // what let this job fail every day while Vercel showed a healthy cron.
    return NextResponse.json({
      message: summary.ok ? 'Email alerts cron job completed' : 'Email alerts cron job completed with errors',
      processed,
      sent,
      errors,
      results,
      debug: {
        vercelEnv: process.env.VERCEL_ENV,
        hasCronSecret: !!cronSecret,
        authHeaderPresent: !!authHeader,
      }
    }, { status: summary.ok ? 200 : 500 });

  } catch (error) {
    console.error('❌ Email alerts cron job failed:', describeErrorForLog(error));
    return NextResponse.json(
      { error: 'Email alerts cron job failed', details: describeErrorForLog(error).message },
      { status: 500 }
    );
  }
}

// GET /api/cron/email-alerts - Vercel automatic cron job trigger
// Vercel cron jobs send GET requests with user-agent: "vercel-cron/1.0"
export async function GET(request: NextRequest) {
  return handleCronJob(request);
}

// POST /api/cron/email-alerts - Manual cron job trigger (requires CRON_SECRET)
export async function POST(request: NextRequest) {
  return handleCronJob(request);
}

// Rate limiting is now simplified to daily emails only

/**
 * Constant-time comparison for cron authentication
 */
function isValidCronAuth(authHeader: string | null, secret: string): boolean {
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    console.log('❌ Auth header missing or invalid prefix');
    return false;
  }
  
  const providedSecret = authHeader.slice(7); // Remove 'Bearer '
  
  // Simple length check first, then timing-safe comparison
  if (providedSecret.length !== secret.length) {
    console.log('❌ Secret length mismatch');
    return false;
  }
  
  const isValid = crypto.timingSafeEqual(
    Buffer.from(providedSecret, 'utf8'),
    Buffer.from(secret, 'utf8')
  );
  
  console.log('🔍 Auth comparison result:', { isValid });
  return isValid;
}

type AlertState = { last_sent_at_utc: string | null; last_seen_ids: unknown[] };
type StateWrite = { ok: boolean; error?: unknown };
type AlertClaim = { release: null | (() => Promise<StateWrite>) };

/**
 * Write last_sent_at_utc and last_seen_ids for one user. Supabase reports a
 * failed write in `error` rather than by throwing, so both are handled.
 *
 * The write is not conditional on the row's previous value, so two runs that
 * overlap can each write a claim; the idempotency key is what stops a second
 * email on the same day in that case.
 */
async function writeAlertState(client: any, userId: string, state: AlertState): Promise<StateWrite> {
  try {
    const { error } = await client.from('alert_settings').update(state).eq('user_id', userId);
    return error ? { ok: false, error: describeErrorForLog(error) } : { ok: true };
  } catch (error) {
    return { ok: false, error: describeErrorForLog(error) };
  }
}

/** When the most recent alert_sent event for a user was written, if any. */
async function readLatestAlertSent(
  client: any,
  userId: string
): Promise<{ ok: true; createdAt: string | null } | { ok: false; error: unknown }> {
  try {
    const { data, error } = await client
      .from('email_events')
      .select('created_at')
      .eq('user_id', userId)
      .eq('event_type', 'alert_sent')
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();
    if (error) return { ok: false, error: describeErrorForLog(error) };
    return { ok: true, createdAt: data?.created_at ?? null };
  } catch (error) {
    return { ok: false, error: describeErrorForLog(error) };
  }
}

/**
 * Undo a claim after a failed send. Returns false when the claim could not be
 * undone: those dogs are then recorded as sent although no email went out, and
 * will not be offered again. That is reported, and is the price of never
 * sending the same dogs twice.
 */
async function releaseClaim(claim: AlertClaim, userRef: string): Promise<boolean> {
  if (!claim.release) return true;
  const released = await claim.release();
  claim.release = null;
  if (!released.ok) {
    console.error(`❌ Could not release the send claim for user ${userRef}; these dogs will not be re-sent:`, released.error);
  }
  return released.ok;
}

/**
 * Send one alert, retrying transient failures. Every attempt carries the same
 * idempotency key and, through `options.reuse`, exactly the same request body,
 * so a retry of a request Resend accepted but that failed on our side gets
 * Resend's first answer back instead of a second delivery.
 */
async function sendEmailWithRetry(
  templateData: any,
  options: { idempotencyKey?: string; reuse?: AlertSendReuse } = {},
  maxRetries: number = 3
): Promise<EmailServiceResponse> {
  let last: EmailServiceResponse = { success: false, error: 'Max retries exceeded' };
  // Set once an attempt in this run has failed without a clear answer.
  let earlierAttemptFailed = false;

  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      last = await sendDogMatchAlert(templateData, options);
    } catch (error) {
      last = { success: false, error: error instanceof Error ? error.message : 'Unknown error' };
    }

    if (last.success) {
      return last;
    }

    if (last.errorCode === DUPLICATE_SEND_CODE) {
      // On the first attempt this means an earlier run already sent today's
      // alert. After a failed attempt in this run it may only mean Resend kept
      // the key from that failed attempt, so delivery cannot be assumed.
      return earlierAttemptFailed
        ? { ...last, duplicate: false, outcomeUnknown: true }
        : { ...last, duplicate: true };
    }

    const inProgressElsewhere = last.errorCode === CONCURRENT_SEND_CODE;
    const transient = inProgressElsewhere
      || last.errorCode === NETWORK_FAILURE_CODE
      || isTransientError(last.error);
    if (!transient) {
      return last;
    }
    if (!inProgressElsewhere) {
      earlierAttemptFailed = true;
    }

    console.log(`⚠️ Transient error on attempt ${attempt}/${maxRetries}:`, redactEmails(String(last.error)));
    if (attempt < maxRetries) {
      // Exponential backoff: 1s, 2s, 4s
      await new Promise(resolve => setTimeout(resolve, Math.pow(2, attempt - 1) * 1000));
    }
  }

  // Another request under this key was still in progress when the retries ran
  // out. Its outcome is not known here.
  if (last.errorCode === CONCURRENT_SEND_CODE) {
    return { ...last, duplicate: false, outcomeUnknown: true };
  }
  return last;
}

/**
 * Check if an error is transient and worth retrying
 */
function isTransientError(error: string | undefined): boolean {
  if (!error) return false;
  
  const transientPatterns = [
    /timeout/i,
    /network/i,
    /connection/i,
    /rate limit/i,
    /temporary/i,
    /service unavailable/i,
    /internal server error/i,
    /bad gateway/i,
    /gateway timeout/i,
  ];
  
  return transientPatterns.some(pattern => pattern.test(error));
}

/**
 * Convert user preferences to search parameters
 */
function convertPreferencesToSearchParams(preferences: any) {
  // Handle both zip_codes array and location string
  let zip = preferences.location;
  if (preferences.zip_codes && Array.isArray(preferences.zip_codes) && preferences.zip_codes.length > 0) {
    zip = preferences.zip_codes[0]; // Use first zip code
  }
  
  return {
    zip: zip,
    radius: preferences.radius || preferences.radius_mi || 50,
    age: preferences.age_preferences || preferences.age || [],
    size: preferences.size_preferences || preferences.size || [],
    includeBreeds: preferences.include_breeds || preferences.breed || [],
    sort: 'freshness' as const,
    limit: 50, // Get more results to filter new ones
  };
}
