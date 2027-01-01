import { z } from 'zod';

// Email alert preferences schema
export const EmailAlertPreferencesSchema = z.object({
  enabled: z.boolean().default(false),
  frequency: z.enum(['daily', 'weekly']).default('daily'),
  maxDogsPerEmail: z.number().min(1).max(10).default(5),
  minMatchScore: z.number().min(0).max(100).default(70),
  includePhotos: z.boolean().default(true),
  includeReasoning: z.boolean().default(true),
});

export type EmailAlertPreferences = z.infer<typeof EmailAlertPreferencesSchema>;

// Email event types
export type EmailEventType = 
  | 'alert_sent'
  | 'alert_failed'
  | 'alert_bounced'
  | 'alert_complained'
  | 'alert_unsubscribed'
  | 'test_email';

// Email event schema
export const EmailEventSchema = z.object({
  userId: z.string().uuid(),
  eventType: z.enum(['alert_sent', 'alert_failed', 'alert_bounced', 'alert_complained', 'alert_unsubscribed', 'test_email']),
  emailProvider: z.string().optional(),
  messageId: z.string().optional(),
  metadata: z.record(z.any()).optional(),
});

export type EmailEvent = z.infer<typeof EmailEventSchema>;

// Dog match for email
export interface EmailDogMatch {
  id: string;
  name: string;
  breeds: string[];
  age: string;
  size: string;
  energy: string;
  temperament: string[];
  location: {
    city: string;
    state: string;
    distanceMi?: number;
  };
  photos: string[];
  reasons: {
    primary150?: string;
    blurb50?: string;
  };
  shelter: {
    name: string;
    /** The organisation's own website, linked from its name. */
    url?: string;
    email?: string;
    phone?: string;
  };
  // null/undefined when the shelter's listing link failed validation upstream
  // (lib/dogProviders.ts nulls dead links). The template then falls back to
  // shelter contact details instead of a listing button.
  url?: string | null;
  // Not printed in the email: the provider fills this with the request time
  // when the shelter gave no date, so it cannot be trusted as a posted date.
  publishedAt?: string;
}

// Email template data schema with validation
export const EmailTemplateDataSchema = z.object({
  user: z.object({
    // users.id. Optional so older callers still work, but the cron always sets it
    // so email_events rows never depend on an email -> id lookup.
    id: z.string().uuid().optional(),
    name: z.string().min(1, 'User name is required'),
    email: z.string().email('Valid email is required'),
  }),
  preferences: z.object({
    zipCodes: z.array(z.string().min(1, 'Zip code cannot be empty')).min(1, 'At least one zip code is required'),
    radiusMi: z.number().min(1).max(500, 'Radius must be between 1 and 500 miles'),
    frequency: z.enum(['daily', 'weekly']),
    // The search the alert job ran, so links back to the site show the same area.
    search: z.object({
      zip: z.string().optional(),
      radius: z.number().optional(),
      age: z.array(z.string()).optional(),
      size: z.array(z.string()).optional(),
      includeBreeds: z.array(z.string()).optional(),
      excludeBreeds: z.array(z.string()).optional(),
    }).optional(),
  }),
  matches: z.array(z.object({
    id: z.string().min(1),
    name: z.string().min(1),
    breeds: z.array(z.string()),
    age: z.string(),
    size: z.string(),
    energy: z.string(),
    temperament: z.array(z.string()),
    location: z.object({
      city: z.string(),
      state: z.string(),
      distanceMi: z.number().optional(),
    }),
    photos: z.array(z.string().url()),
    reasons: z.object({
      primary150: z.string().optional(),
      blurb50: z.string().optional(),
    }),
    shelter: z.object({
      // Every dog in an email names the organisation it belongs to.
      name: z.string().trim().min(1),
      url: z.string().url().optional(),
      email: z.string().email().optional(),
      phone: z.string().optional(),
    }),
    // A dog can legitimately have no working listing link (see EmailDogMatch.url).
    // When a link is present it must still be a real URL: '#' or '' are rejected.
    url: z.string().url().nullable().optional(),
  })).min(1, 'At least one match is required'),
  unsubscribeUrl: z.string().url('Valid unsubscribe URL is required'),
  dashboardUrl: z.string().url('Valid dashboard URL is required'),
  totalMatches: z.number().min(0),
  generatedAt: z.string().datetime('Valid ISO datetime is required'),
});

export type EmailTemplateData = z.infer<typeof EmailTemplateDataSchema>;

// Email service response
export interface EmailServiceResponse {
  success: boolean;
  messageId?: string;
  error?: string;
  /** The provider's error code, when it gave one (e.g. Resend's `name`). */
  errorCode?: string;
  /**
   * True when Resend refused the send because an email with the same
   * idempotency key was already sent in the last 24 hours. Nothing was
   * delivered by this call, and nothing should be retried.
   */
  duplicate?: boolean;
  /**
   * True when it is not known whether an email was delivered: Resend refused a
   * repeat after an earlier attempt in the same run had failed, or another
   * request under the same key was still in progress when the retries ran out.
   */
  outcomeUnknown?: boolean;
}

