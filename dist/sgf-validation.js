// ============ SGF 形式検証 ============
// SGF として成立する最低限の構造を持つかを判定する純粋関数。
//
// SGFParser.parse は例外を投げない設計のため、SGF 以外のファイルや
// テキストを読み込んでも「0手の成功」となり、resetForSgfLoad によって
// 現在の作業内容が消去されていた。本関数はその最前線となる検証を担う。
/**
 * SGF として最低限の構造を持つかを判定する。
 *
 * 判定基則 (SGF FF[4] の最小構造に基づく):
 * 1. ゲームツリー開始 '(' とノード区切り ';' を含むこと
 * 2. 盤面の実質コンテンツを含むこと:
 *    - 置石・問題図プロパティ: AB / AW / HA
 *    - 着手: ;B[..] / ;W[..]
 *    - マーカー: LB / CR / TR / SQ / MA
 *    (GN[..] 等のメタ情報のみでは「内容が空」のため不正とする)
 */
export function looksLikeSgf(text) {
    if (!text) {
        return false;
    }
    if (!text.includes('(') || !text.includes(';')) {
        return false;
    }
    const hasContent = /[(;]?\b(AB|AW|HA|LB|CR|TR|SQ|MA)\[/i.test(text) || /;[BW]\[/i.test(text);
    return hasContent;
}
//# sourceMappingURL=sgf-validation.js.map