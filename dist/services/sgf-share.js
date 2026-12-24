import { looksLikeSgf } from '../sgf-validation.js';
export class SGFShare {
    constructor(parser) {
        this.parser = parser;
    }
    // ============ URL共有用エンコード ============
    /**
     * SGF テキストを URL パラメータ用の Base64 にエンコードする。
     *
     * btoa は U+00FF を超える文字 (日本語タイトル・LB ラベル等) で
     * InvalidCharacterError を投げるため、TextEncoder で UTF-8 バイト列に
     * 変換してから Base64 化する。純 ASCII テキストは従来の btoa 直接呼び出しと
     * 同一の結果になるため、過去に共有された URL とも互換性がある。
     */
    encodeForURL(sgfData) {
        try {
            const bytes = new TextEncoder().encode(sgfData);
            let binary = '';
            for (let i = 0; i < bytes.length; i++) {
                binary += String.fromCharCode(bytes[i]);
            }
            return btoa(binary);
        }
        catch (error) {
            console.error('URL エンコードエラー:', error);
            return '';
        }
    }
    // ============ URL共有用デコード ============
    /**
     * URL パラメータの Base64 を SGF テキストにデコードする。
     * UTF-8 バイト列を経由して復元するため日本語テキストも正しく戻る。
     * 無効な Base64 の場合は空文字列を返す。
     */
    decodeFromURL(encodedData) {
        try {
            const binary = atob(encodedData);
            const bytes = Uint8Array.from(binary, (ch) => ch.charCodeAt(0));
            return new TextDecoder().decode(bytes);
        }
        catch (error) {
            console.error('URL デコードエラー:', error);
            return '';
        }
    }
    // ============ URL共有機能 ============
    createShareURL(sgfData, baseURL) {
        const compressed = this.encodeForURL(sgfData);
        const base = baseURL ||
            (window.location.hostname === '127.0.0.1' || window.location.hostname === 'localhost'
                ? 'https://sentoku870.github.io/tumego/'
                : window.location.origin + window.location.pathname);
        return base + '?sgf=' + compressed;
    }
    // ============ URL からSGF読み込み ============
    loadFromURL() {
        try {
            const urlParams = new URLSearchParams(window.location.search);
            const sgfParam = urlParams.get('sgf');
            if (sgfParam) {
                const sgfData = this.decodeFromURL(sgfParam);
                // デコード結果が空 (無効な Base64 など) の場合、parse('') は
                // 「0手の成功」として盤面リセットを引き起こすため、失敗として扱う。
                if (!sgfData.trim()) {
                    console.error('URL デコード結果が空です。無効な共有URLの可能性があります');
                    return null;
                }
                // 復号は成功しても SGF 形式でなければ同じく失敗として扱う。
                if (!looksLikeSgf(sgfData)) {
                    console.error('URL からデコードしたデータはSGF形式ではありません');
                    return null;
                }
                const result = this.parser.parse(sgfData);
                // URL パラメータをクリア（履歴を汚さない）
                if (window.history && window.history.replaceState) {
                    const newURL = window.location.protocol + "//" + window.location.host + window.location.pathname;
                    window.history.replaceState({}, document.title, newURL);
                }
                return result;
            }
            return null;
        }
        catch (error) {
            return null;
        }
    }
}
//# sourceMappingURL=sgf-share.js.map