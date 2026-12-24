/**
 * startColor と answerMode を常にペアで書き換える統一ヘルパー。
 *
 * これまで「先手はどちらか」が startColor (着手判定) と answerMode (UI表示・
 * 共有文言) の二重管理で、片方だけ書き換える経路 (問題ボタン、置石設定、
 * SGF の PL/HA 読込など) で食い違うバグが発生していた。
 * startColor を正として answerMode を導出する単一情報源とする (2026-12-24)。
 */
export function setStartColorSynced(state, color) {
    state.startColor = color;
    state.answerMode = color === 2 ? 'white' : 'black';
}
export class ModeController {
    constructor(state) {
        this.state = state;
    }
    /** 配置モード (black/white/alt) を切り替える */
    setMode(mode) {
        this.state.mode = mode;
    }
    /** 消去モードをオン／オフする */
    setEraseMode(enabled) {
        this.state.eraseMode = enabled;
    }
    /** 先手色 (黒/白) を切り替える (answerMode も同期する) */
    setStartColor(color) {
        setStartColorSynced(this.state, color);
    }
    /** 解答モードでの先手色 (黒先/白先) を切り替える (startColor も同期する) */
    setAnswerMode(mode) {
        setStartColorSynced(this.state, mode === 'white' ? 2 : 1);
    }
    /** バインド時の初期化: 編集モード・解答モード・消去モードを既定値に戻す */
    resetInteractionModes() {
        this.state.mode = 'alt';
        this.state.numberMode = false;
        this.state.eraseMode = false;
    }
    /** 現在の着手色を計算する */
    get currentColor() {
        if (this.state.numberMode) {
            return this.state.turn % 2 === 0
                ? this.state.startColor
                : (3 - this.state.startColor);
        }
        if (this.state.mode === 'alt') {
            return this.state.turn % 2 === 0
                ? this.state.startColor
                : (3 - this.state.startColor);
        }
        return this.state.mode === 'black' ? 1 : 2;
    }
}
//# sourceMappingURL=mode-controller.js.map