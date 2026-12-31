import { runResponse, isOpenAIConfigured } from '@/lib/openai-client';

export type InferredTraits = {
  energy?: 'low'|'medium'|'high'|null;
  barky?: boolean|null;
  kidFriendly?: 'yes'|'no'|'unknown';
  apartmentOk?: boolean|null;
  evidence: { field: string; quote: string }[];
  confidence: number; // 0..1
};

const EMPTY_TRAITS: InferredTraits = { evidence: [], confidence: 0 };

/**
 * Extract traits from one dog's description with the AI provider.
 *
 * Server-only, and deliberately not reachable over HTTP: every call spends on
 * the AI account, so callers decide whether a request is allowed to spend
 * before they get here.
 */
export async function inferTraitsFromText(description: string, tags: string[] | string | undefined): Promise<InferredTraits> {
  if (!isOpenAIConfigured()) {
    return { ...EMPTY_TRAITS };
  }

  const prompt = `You are an adoption trait extractor. Read a dog's description and tags. Extract structured traits supported by text.

Return JSON with this schema:
{
  "energy": "low"|"medium"|"high" | null,
  "barky": true|false | null,
  "kidFriendly": "yes"|"no"|"unknown",
  "apartmentOk": true|false | null,
  "evidence": [{ "field": string, "quote": string }][],
  "confidence": number
}

Guidelines:
- Only claim traits that have direct textual support. Do not guess.
- Include short evidence quotes from the description/tags.
- Examples:
  * "couch potato", "calm", "relaxed" → "energy":"low"
  * "energetic", "needs lots of exercise" → "energy":"high"
  * "barks a lot", "vocal", "alert watchdog" → "barky":true
  * "great with kids", "kid friendly" → "kidFriendly":"yes"
  * "not good with children" → "kidFriendly":"no"
  * "good for apartments", "apartment friendly" → "apartmentOk":true
- If a trait is not supported by text, omit or set to null/unknown.
- Always include evidence for any extracted trait.
- Confidence is your self-assessment of accuracy, 0.0 to 1.0.

Description: ${description || ''}
Tags: ${Array.isArray(tags) ? tags.join(', ') : (tags || '')}

Output JSON only. No prose.`;

  const response = await runResponse({
    model: 'gpt-4o-mini',
    messages: [
      { role: 'system', content: 'You extract dog adoption traits into structured JSON.' },
      { role: 'user', content: prompt },
    ],
    temperature: 0,
    response_format: { type: 'json_object' },
    max_tokens: 350,
  });

  let parsed: InferredTraits;
  try {
    parsed = JSON.parse(response.output_text);
  } catch {
    parsed = { ...EMPTY_TRAITS };
  }
  if (!parsed.evidence) parsed.evidence = [];
  if (typeof parsed.confidence !== 'number') parsed.confidence = 0.5;
  return parsed;
}
