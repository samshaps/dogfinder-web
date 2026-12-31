/**
 * The alert settings form must only offer controls that change something.
 * Four settings (max dogs per email, minimum match score, include photos,
 * include AI reasoning) are not read by the alert job and are not stored, so
 * the form must not show them. The project has no browser test environment, so
 * this reads the component's source.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const source = readFileSync(path.join(__dirname, '..', 'components', 'EmailAlertSettings.tsx'), 'utf8');
// What is rendered or wired up, without the comments that explain the removal.
const code = source.replace(/\{\/\*[\s\S]*?\*\/\}/g, '').replace(/^\s*\/\/.*$/gm, '');

describe('EmailAlertSettings', () => {
  it.each([
    ['max dogs per email', /max-dogs-per-email|Max Dogs Per Email|maxDogsPerEmail/],
    ['minimum match score', /min-match-score|Minimum Match Score|minMatchScore/],
    ['include photos', /include-photos-toggle|Include Photos|includePhotos/],
    ['include AI reasoning', /include-reasoning-toggle|Include AI Reasoning|includeReasoning/],
  ])('does not offer or update "%s"', (_name, pattern) => {
    expect(code).not.toMatch(pattern);
  });

  it('still offers the controls that do something', () => {
    expect(code).toContain('id="alert-frequency"');
    expect(code).toMatch(/handleUpdateSettings\(\{ frequency:/);
    expect(code).toContain('Test Email');
  });
});
