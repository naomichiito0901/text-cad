// 画面テストのブラウザ起動。 環境変数 BROWSER=chromium|firefox|webkit で切り替える (既定 chromium)
const pw = require('playwright');

const name = process.env.BROWSER || 'chromium';
if (!pw[name]) throw new Error(`BROWSER=${name} は未対応です (chromium / firefox / webkit)`);

// Chromium は GPU の無い環境でも WebGL が動くようソフトウェア描画にする
const opts = {
  chromium: { args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] },
  firefox: {},
  webkit: {},
}[name];

// launch({ waitKernel: false }) で、読み込み中の状態を観察するテスト (test18) 用に、次の 2 つの補助を無効にできる
//  - goto のあと、計算エンジンの読み込み (ready / error) を待つ
//  - waitForTimeout のあと、干渉の計算 (非同期) の完了を待つ。 画面の更新が非同期になっても、
//    固定の待ち時間で判定している既存のテストが不安定にならないようにするため
function patchPage(page, helpers) {
  if (helpers) {
    const goto = page.goto.bind(page);
    page.goto = async (...a) => {
      const r = await goto(...a);
      await page.waitForFunction(() => window.__cad && window.__cad.kernel && ['ready', 'error'].includes(window.__cad.kernel.state.phase), null, { timeout: 120000 }).catch(() => {});
      return r;
    };
    const wait = page.waitForTimeout.bind(page);
    page.waitForTimeout = async (ms) => {
      await wait(ms);
      await page.evaluate(() => (window.__cad && window.__cad.settled ? window.__cad.settled() : null)).catch(() => {});
    };
  }
  return page;
}

// テスト中の「今日」を固定する。 実行した日付に左右されないようにするため (納期・改訂履歴の日付・凍結データの比較)。
// 固定する日付は、テストの YAML や凍結データに書いてある日付のどれとも違う日にする (凍結データの <TODAY> の置き換えと混ざらないように)
const FIXED_NOW = process.env.FIXED_NOW || '2026-11-26T12:00:00Z';
async function freezeDate(context) { await context.clock.setFixedTime(new Date(FIXED_NOW)); return context; }

function patchBrowser(b, helpers, noWebgl) {
  const newContext = b.newContext.bind(b);
  b.newContext = async (...a) => {
    const c = await freezeDate(await newContext(...a));
    // noWebgl: WebGL を使えない環境を、どのブラウザでも再現する (getContext('webgl') が null を返す)。
    if (noWebgl) {
      await c.addInitScript(() => {
        const orig = HTMLCanvasElement.prototype.getContext;
        HTMLCanvasElement.prototype.getContext = function (type, ...rest) { return /webgl/i.test(String(type)) ? null : orig.call(this, type, ...rest); };
      });
    }
    const newPage = c.newPage.bind(c);
    c.newPage = async (...x) => patchPage(await newPage(...x), helpers);
    return c;
  };
  const newPage = b.newPage.bind(b);
  b.newPage = async (...a) => { const p = await newPage(...a); await freezeDate(p.context()); return patchPage(p, helpers); };
  return b;
}

exports.name = name;
exports.FIXED_NOW = FIXED_NOW;
// NO_WEBGL=1 で、全テストを WebGL の無い環境で実行する (GPU の無い CI の Firefox と同じ状況の再現)
exports.launch = async ({ waitKernel = true, noWebgl = false } = {}) => patchBrowser(await pw[name].launch(opts), waitKernel, noWebgl || !!process.env.NO_WEBGL);
