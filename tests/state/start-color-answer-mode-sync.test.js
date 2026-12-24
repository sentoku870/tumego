import { DEFAULT_CONFIG } from '../../dist/types.js';
import { GameStore } from '../../dist/state/game-store.js';
import { GoEngine } from '../../dist/go-engine.js';
import { HistoryManager } from '../../dist/history-manager.js';
import { SGFParser } from '../../dist/sgf-parser.js';

const createBoard = (size) =>
  Array.from({ length: size }, () => Array.from({ length: size }, () => 0));

const createState = (overrides = {}) => ({
  boardSize: 9,
  board: createBoard(9),
  mode: 'alt',
  eraseMode: false,
  history: [],
  turn: 0,
  sgfMoves: [],
  numberMode: false,
  startColor: 1,
  sgfIndex: 0,
  numberStartIndex: 0,
  komi: DEFAULT_CONFIG.DEFAULT_KOMI,
  handicapStones: 0,
  handicapPositions: [],
  answerMode: 'black',
  problemDiagramSet: false,
  problemDiagramBlack: [],
  problemDiagramWhite: [],
  sgfLoadedFromExternal: false,
  capturedCounts: { black: 0, white: 0 },
  markers: [],
  markerMode: false,
  activeMarkerKind: null,
  rootMarkers: [],
  nodeMarkers: [],
  koPoint: null,
  ...overrides,
});

describe('startColor / answerMode 単一情報源 (sync)', () => {
  let engine, state, history, store, parser;

  beforeEach(() => {
    engine = new GoEngine();
    history = new HistoryManager();
    state = createState();
    store = new GameStore(state, engine, history);
    parser = new SGFParser();
  });

  describe('setters は両フィールドを同期する', () => {
    test('setStartColor(2) は answerMode を白先に同期する', () => {
      store.setStartColor(2);
      expect(state.startColor).toBe(2);
      expect(state.answerMode).toBe('white');
    });

    test('setStartColor(1) は answerMode を黒先に同期する', () => {
      store.setStartColor(2);
      store.setStartColor(1);
      expect(state.startColor).toBe(1);
      expect(state.answerMode).toBe('black');
    });

    test('setAnswerMode(white) は startColor を 2 に同期する', () => {
      store.setAnswerMode('white');
      expect(state.answerMode).toBe('white');
      expect(state.startColor).toBe(2);
    });

    test('setAnswerMode(black) は startColor を 1 に同期する', () => {
      store.setAnswerMode('white');
      store.setAnswerMode('black');
      expect(state.answerMode).toBe('black');
      expect(state.startColor).toBe(1);
    });
  });

  describe('問題ボタン回帰: 白先→問題図確定で黒先に戻る', () => {
    test('白先解答→編集へ戻る→問題図再確定で最初の石が黒になる', () => {
      // 1) 白先で解答モードにする
      store.setAnswerMode('white');
      store.setProblemDiagram();
      store.enterSolveMode();
      expect(state.startColor).toBe(2);

      // 2) 編集へ戻る (bindExitSolveBtn 相当)
      store.exitSolveModeForEditing();
      expect(state.numberMode).toBe(false);

      // 3) 問題ボタン相当: setProblemDiagram + setAnswerMode('black') + enterSolveMode
      //    (旧実装では setAnswerMode が startColor を変えず、白石が置かれ続けた)
      store.setProblemDiagram();
      store.setAnswerMode('black');
      store.enterSolveMode();

      expect(state.startColor).toBe(1);
      expect(state.answerMode).toBe('black');
      expect(store.currentColor).toBe(1);
    });
  });

  describe('SGF 読込 (PL / HA)', () => {
    test('PL[W] 付き SGF で answerMode も白先になる', () => {
      const parsed = parser.parse('(;GM[1]FF[4]SZ[9]PL[W]AB[cc])');
      store.applySgfMeta(parsed.gameInfo);
      expect(state.startColor).toBe(2);
      expect(state.answerMode).toBe('white');
    });

    test('HA 付き SGF (startColor=2) で answerMode も白先になる', () => {
      const parsed = parser.parse('(;GM[1]FF[4]SZ[9]HA[2]AB[cc][dd])');
      expect(parsed.gameInfo.startColor).toBe(2);
      store.applySgfMeta(parsed.gameInfo);
      expect(state.startColor).toBe(2);
      expect(state.answerMode).toBe('white');
    });
  });

  describe('置石設定', () => {
    test('置石適用で answerMode も白先になる (表示と手番の一致)', () => {
      store.setHandicap(4);
      expect(state.startColor).toBe(2);
      expect(state.answerMode).toBe('white');
    });

    test('even (互先) 選択で黒先に戻る', () => {
      store.setHandicap(4);
      store.setHandicap('even');
      expect(state.startColor).toBe(1);
      expect(state.answerMode).toBe('black');
    });
  });

  describe('全消去', () => {
    test('全消去で先手が黒 (デフォルト) に戻り answerMode も同期する', () => {
      store.setAnswerMode('white');
      store.resetForClearAll();
      expect(state.startColor).toBe(1);
      expect(state.answerMode).toBe('black');
    });
  });

  describe('履歴復元', () => {
    test('復元後も startColor と answerMode のペアが整合する', () => {
      store.setAnswerMode('white');
      history.save('白先の状態', state);
      store.setAnswerMode('black');

      expect(store.undo()).toBe(true);
      expect(state.startColor).toBe(2);
      expect(state.answerMode).toBe('white');
    });
  });

  describe('SGF export の PL[W]', () => {
    test('白先・着手なしの問題図は PL[W] を出力する', () => {
      store.setAnswerMode('white');
      const exported = parser.export(state);
      expect(exported).toContain('PL[W]');
    });

    test('黒先・着手なしは PL を出力しない', () => {
      const exported = parser.export(state);
      if (exported.includes('PL[')) {
        throw new Error(`unexpected PL in export: ${exported}`);
      }
    });

    test('着手がある場合は PL を出力しない (先頭着手色から推定可能)', () => {
      store.setAnswerMode('white');
      state.sgfMoves = [{ col: 2, row: 2, color: 2 }];
      const exported = parser.export(state);
      if (exported.includes('PL[')) {
        throw new Error(`unexpected PL in export: ${exported}`);
      }
    });

    test('PL[W] 出力→再読込で白先が復元される (round-trip)', () => {
      store.setAnswerMode('white');
      const exported = parser.export(state);
      const reparsed = parser.parse(exported);
      expect(reparsed.gameInfo.startColor).toBe(2);
    });
  });
});
