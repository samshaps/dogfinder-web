import { describe, it, expect } from 'vitest';
import { checkPlanAllowsAlerts, easternWeekday, isDueByCadence, normalizeCadence } from '@/lib/email/send-rules';

describe('alert send rules', () => {
  describe('cadence', () => {
    it('treats anything other than weekly as daily', () => {
      expect(normalizeCadence('weekly')).toBe('weekly');
      expect(normalizeCadence('Weekly')).toBe('weekly');
      expect(normalizeCadence('daily')).toBe('daily');
      expect(normalizeCadence(undefined)).toBe('daily');
      expect(normalizeCadence('hourly')).toBe('daily');
    });

    it('daily is due on every run', () => {
      for (let day = 4; day <= 10; day++) {
        expect(isDueByCadence('daily', new Date(Date.UTC(2027, 0, day, 17)))).toBe(true);
      }
    });

    it('weekly is due on exactly one run in seven, the Monday one', () => {
      const due = [];
      for (let day = 4; day <= 10; day++) {
        const run = new Date(Date.UTC(2027, 0, day, 17));
        if (isDueByCadence('weekly', run)) due.push(easternWeekday(run));
      }
      expect(due).toEqual(['Monday']);
    });

    it('uses US Eastern time for the day, in winter and in summer', () => {
      // The 17:00 UTC run is 12pm EST in winter and 1pm EDT in summer: Monday either way.
      expect(easternWeekday(new Date('2027-01-04T17:00:00Z'))).toBe('Monday');
      expect(easternWeekday(new Date('2027-07-05T17:00:00Z'))).toBe('Monday');
      // 03:00 UTC on Tuesday is still Monday evening in New York.
      expect(easternWeekday(new Date('2027-01-05T03:00:00Z'))).toBe('Monday');
      expect(isDueByCadence('weekly', new Date('2027-01-05T03:00:00Z'))).toBe(true);
    });
  });

  describe('plan', () => {
    it('allows Pro', () => {
      expect(checkPlanAllowsAlerts({ isPro: true })).toEqual({ allowed: true });
    });

    it('refuses a free plan', () => {
      expect(checkPlanAllowsAlerts({ isPro: false })).toEqual({ allowed: false, reason: 'not_pro' });
      expect(checkPlanAllowsAlerts({})).toEqual({ allowed: false, reason: 'not_pro' });
    });

    it('refuses, as unknown, when the plan lookup failed', () => {
      expect(checkPlanAllowsAlerts(null)).toEqual({ allowed: false, reason: 'plan_unknown' });
      expect(checkPlanAllowsAlerts(undefined)).toEqual({ allowed: false, reason: 'plan_unknown' });
    });
  });
});
