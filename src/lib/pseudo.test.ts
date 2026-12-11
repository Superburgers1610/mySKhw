import { describe, expect, it } from 'vitest';
import { pseudoMessages, pseudoText } from './pseudo';

describe('pseudo-locale', () => {
  it('accents and lengthens text, keeping ICU arguments and tags', () => {
    const out = pseudoText('Posted {count, plural, one {# item} other {# items}} <b>now</b>');
    expect(out).toMatch(
      /^⟦Pöstéd \{count, plural, one \{# item\} other \{# items\}\} <b>ñöw<\/b>·+⟧$/,
    );
    expect(out.length).toBeGreaterThan(60);
  });

  it('walks nested message objects', () => {
    expect(pseudoMessages({ a: { b: 'Hi' } })).toEqual({ a: { b: pseudoText('Hi') } });
  });
});
