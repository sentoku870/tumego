import { looksLikeSgf } from '../dist/sgf-validation.js';

describe('looksLikeSgf()', () => {
  test('accepts SGF with setup stones (AB)', () => {
    expect(looksLikeSgf('(;GM[1]FF[4]SZ[9]AB[cc])')).toBe(true);
  });

  test('accepts SGF with moves only', () => {
    expect(looksLikeSgf('(;GM[1]FF[4]SZ[9];B[dd];W[ee])')).toBe(true);
  });

  test('accepts SGF with handicap property', () => {
    expect(looksLikeSgf('(;GM[1]FF[4]SZ[19]HA[4]AB[dd][pp])')).toBe(true);
  });

  test('accepts SGF with problem diagram (AB + AW)', () => {
    expect(looksLikeSgf('(;GM[1]FF[4]SZ[9]AB[cc]AW[dd][ee])')).toBe(true);
  });

  test('accepts SGF with markers only', () => {
    expect(looksLikeSgf('(;GM[1]FF[4]SZ[9]LB[aa:A]CR[bb])')).toBe(true);
  });

  test('accepts SGF with whitespace and line breaks', () => {
    expect(looksLikeSgf('  \n(;GM[1]FF[4]SZ[9]\nAB[cc]\n)\n')).toBe(true);
  });

  test('accepts minimal SGF (;B[aa])', () => {
    expect(looksLikeSgf('(;B[aa])')).toBe(true);
  });

  test('rejects empty string', () => {
    expect(looksLikeSgf('')).toBe(false);
  });

  test('rejects plain text', () => {
    expect(looksLikeSgf('hello world')).toBe(false);
  });

  test('rejects JSON', () => {
    expect(looksLikeSgf('{"title": "not sgf"}')).toBe(false);
  });

  test('rejects Japanese prose', () => {
    expect(looksLikeSgf('これはSGFではありません')).toBe(false);
  });

  test('rejects tree without any board content', () => {
    // メタ情報のみ = 内容が空 → 現在の作業を消去するため不正とする
    expect(looksLikeSgf('(;GM[1]FF[4]SZ[9]GN[タイトル]KM[6.5])')).toBe(false);
  });

  test('rejects move-like text without tree structure', () => {
    expect(looksLikeSgf(';B[dd] ;W[ee]')).toBe(false);
  });
});
