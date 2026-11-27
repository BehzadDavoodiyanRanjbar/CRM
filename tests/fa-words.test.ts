import { describe, expect, it } from 'vitest';
import { numberToWords as w } from '@/lib/fa-words';
describe('numberToWords', () => {
  it('basic', () => { expect(w(0)).toBe('صفر'); expect(w(7)).toBe('هفت'); expect(w(13)).toBe('سیزده'); expect(w(21)).toBe('بیست و یک'); expect(w(100)).toBe('یکصد'); expect(w(115)).toBe('یکصد و پانزده'); });
  it('thousands and up', () => {
    expect(w(1000)).toBe('یک هزار'); expect(w(1_100_000)).toBe('یک میلیون و یکصد هزار');
    expect(w(1_234_567)).toBe('یک میلیون و دویست و سی و چهار هزار و پانصد و شصت و هفت');
    expect(w(2_000_000_000)).toBe('دو میلیارد'); expect(w(1_000_000_000_000)).toBe('یک هزار میلیارد'); expect(w(-5)).toBe('منفی پنج');
  });
});
