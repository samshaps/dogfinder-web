import { NextRequest, NextResponse } from 'next/server';
import { runResponse, isOpenAIConfigured } from '@/lib/openai-client';
import { checkAiBudget } from '@/lib/api/ai-budget';
import { detectNormPrefsContradictions } from '@/lib/utils/detect-contradictions';

export type NormPrefs = {
  age?: Array<'puppy'|'young'|'adult'|'senior'>;
  size?: Array<'small'|'medium'|'large'>;
  energy?: 'low'|'medium'|'high'|null;
  temperament?: string[];
  notes?: string[];
  warnings?: string[];
};

// Free text from the search form. Longer input is not sent to the AI provider.
const MAX_GUIDANCE_LENGTH = 2000;

export async function POST(req: NextRequest) {
  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid request' }, { status: 400 });
  }

  try {
    const guidance = body?.guidance;

    if (typeof guidance !== 'string' || guidance.length > MAX_GUIDANCE_LENGTH) {
      return NextResponse.json({} as NormPrefs);
    }

    // The allowance is spent only when an AI call can follow: nothing to read, or
    // no provider, costs nothing.
    if (guidance.trim().length === 0) {
      return NextResponse.json({} as NormPrefs);
    }
    if (!isOpenAIConfigured()) {
      console.warn('OpenAI not configured, returning empty preferences');
      return NextResponse.json({} as NormPrefs);
    }

    // Over the allowance, or the limit store is unavailable: skip the AI check.
    // The search page treats an empty answer as "no warnings".
    const budget = await checkAiBudget(req, 'normalize-guidance');
    if (!budget.allowed) {
      console.log(`normalize-guidance: AI step skipped: ${budget.reason}`);
      return NextResponse.json({} as NormPrefs);
    }

    const prompt = `You are an adoption preference normalizer. Convert a messy free-text user note into structured adoption preferences.

Return JSON with this schema:
{
  "age": ["puppy"|"young"|"adult"|"senior"]?,
  "size": ["small"|"medium"|"large"]?,
  "energy": "low"|"medium"|"high"|null,
  "temperament": [string]?,
  "notes": [string]?
}

Guidelines:
- Map synonyms explicitly. Examples:
  * "big" or "giant" → "large"
  * "small", "tiny", "toy" → "small"
  * "medium-sized" → "medium"
  * "chill", "calm", "laid-back", "relaxed", "easygoing", "low key" → "low" energy
  * "active", "energetic", "high energy" → "high" energy
- Only include traits clearly mentioned. Do not guess.
- If nothing is mentioned for a category, omit it.
- Always include a "notes" array describing your mappings.

User note: ${guidance || ''}

Output JSON only. No prose.`;

    const response = await runResponse({
      model: 'gpt-4o-mini',
      messages: [
        { role: 'system', content: 'You normalize adoption preferences to structured JSON.' },
        { role: 'user', content: prompt },
      ],
      temperature: 0,
      response_format: { type: 'json_object' },
      max_tokens: 300,
    });

    let parsed: NormPrefs;
    try {
      parsed = JSON.parse(response.output_text);
    } catch {
      parsed = {};
    }
    parsed.warnings = detectNormPrefsContradictions(parsed);
    return NextResponse.json(parsed as NormPrefs);
  } catch (e) {
    // Fixed text: a provider error's own message can carry request or key detail.
    console.error('normalize-guidance failed:', e instanceof Error ? e.name : 'unknown error');
    return NextResponse.json({ error: 'normalize-guidance failed' }, { status: 500 });
  }
}


