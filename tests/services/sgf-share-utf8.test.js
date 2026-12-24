import { SGFParser } from '../../dist/sgf-parser.js';
import { SGFShare } from '../../dist/services/sgf-share.js';

/** URLSearchParams を sgf パラメータ付きで差し替えて fn を実行し、元に戻す */
const withSgfParam = (encoded, fn) => {
  const origParams = global.URLSearchParams;
  global.URLSearchParams = class {
    get(key) {
      return key === 'sgf' ? encoded : null;
    }
    has(key) {
      return key === 'sgf' && encoded !== null;
    }
  };
  const origReplaceState = global.window.history.replaceState;
  global.window.history.replaceState = () => {};
  try {
    fn();
  } finally {
    global.URLSearchParams = origParams;
    global.window.history.replaceState = origReplaceState;
  }
};

describe('SGFShare UTF-8 URL encoding', () => {
  const parser = new SGFParser();
  const share = new SGFShare(parser);

  describe('encodeForURL / decodeFromURL', () => {
    test('round-trips Japanese title and LB label (btoa used to throw)', () => {
      const sgf = '(;GM[1]FF[4]SZ[9]GN[黒の死活]AB[cc]LB[dd:黒];B[ee]LB[ff:A])';
      const encoded = share.encodeForURL(sgf);
      expect(encoded).not.toBe('');
      expect(share.decodeFromURL(encoded)).toBe(sgf);
    });

    test('round-trips simple ASCII SGF', () => {
      const sgf = '(;GM[1]FF[4]SZ[9];B[dd])';
      const encoded = share.encodeForURL(sgf);
      expect(share.decodeFromURL(encoded)).toBe(sgf);
    });

    test('keeps legacy pure-ASCII URLs decodable (backward compatibility)', () => {
      const sgf = '(;GM[1]FF[4]SZ[9];B[dd])';
      const legacyEncoded = btoa(sgf); // 従来方式のエンコード結果
      expect(share.decodeFromURL(legacyEncoded)).toBe(sgf);
    });

    test('returns empty string for malformed base64', () => {
      expect(share.decodeFromURL('!!!not-base64!!!')).toBe('');
    });
  });

  describe('loadFromURL', () => {
    test('returns null for invalid base64 param (failure instead of 0-move success)', () => {
      let result = 'unset';
      withSgfParam('!!!invalid!!!', () => {
        result = share.loadFromURL();
      });
      expect(result).toBeNull();
    });

    test('returns null when decoded text is not SGF', () => {
      // 復号は成功するが SGF 形式ではないデータ
      const encoded = btoa('hello world, this is not SGF');
      let result = 'unset';
      withSgfParam(encoded, () => {
        result = share.loadFromURL();
      });
      expect(result).toBeNull();
    });

    test('loads SGF with Japanese text end-to-end', () => {
      const sgf = '(;GM[1]FF[4]SZ[9]GN[九路の詰碁]AB[cc])';
      const encoded = share.encodeForURL(sgf);
      let result = null;
      withSgfParam(encoded, () => {
        result = share.loadFromURL();
      });
      expect(result).not.toBeNull();
      expect(result.gameInfo.title).toBe('九路の詰碁');
    });

    test('loads SGF with Japanese LB label end-to-end', () => {
      const sgf = '(;GM[1]FF[4]SZ[9]AB[cc]LB[dd:黒])';
      const encoded = share.encodeForURL(sgf);
      let result = null;
      withSgfParam(encoded, () => {
        result = share.loadFromURL();
      });
      expect(result).not.toBeNull();
      expect(result.rawSGF).toContain('LB[dd:黒]');
    });
  });
});
