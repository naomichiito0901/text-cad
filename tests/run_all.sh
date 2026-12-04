#!/bin/bash
# 全回帰テストを順に実行する。 使い方: bash tests/run_all.sh
#   CAD_OUT : 出力先 (既定 /tmp/cad-out)
#   BROWSER : chromium | webkit (既定 chromium)。Python の出力検証は chromium のときだけ実行
#             (STEP/STL/IFC/DXF の生成はブラウザに依存しない JS のため)。 VALIDATE=1 で強制実行
#   PYTHON  : Python の実行ファイル (未指定なら .venv/bin/python、無ければ python3)
# 前提: npm ci と python3 build.py 済み (画面テストは dist-offline/ のオフライン版を開く)。 Python 検証には tests/requirements.txt のパッケージが必要
cd "$(dirname "$0")" || exit 1
export CAD_OUT="${CAD_OUT:-/tmp/cad-out}"; mkdir -p "$CAD_OUT"
export BROWSER="${BROWSER:-chromium}"
if [ -n "$PYTHON" ]; then PY="$PYTHON"; elif [ -x ../.venv/bin/python ]; then PY=../.venv/bin/python; else PY=python3; fi
fail=0
if bash ci-scripts.test.sh > "$CAD_OUT/ci-scripts.log" 2>&1; then echo "ok   ci-scripts"; else echo "FAIL ci-scripts"; tail -10 "$CAD_OUT/ci-scripts.log"; fail=1; fi
echo "browser: $BROWSER"
for t in test2 test5 test6 test7 test8 test9 test10 test11 test14 test15 test16 test17 test18 test19 test20 test21 test22 test23 test24 freeze test26 test27 test28 test29 test30 test31 test32 test33 test34 test35 test36 test37 test38 test39 test40 test41 test42 test43 test44 test45 test46 test47; do
  node $t.js > "$CAD_OUT/$t.log" 2>&1 || { echo "FAIL(node) $t"; tail -25 "$CAD_OUT/$t.log" | cut -c1-300; fail=1; continue; }
  if grep -q "ERRORS \[\]" "$CAD_OUT/$t.log"; then echo "ok   $t"; else echo "FAIL $t (ブラウザエラーあり: $CAD_OUT/$t.log)"; tail -25 "$CAD_OUT/$t.log" | cut -c1-400 | sed 's/^/    | /'; fail=1; fi
done
if [ "$BROWSER" = chromium ] || [ -n "$VALIDATE" ]; then
  # 実 CAD での確認用パック (tools/verify-pack): アプリで作り、validate9.py が別の道具で読み直す
  rm -rf "$CAD_OUT/verify-pack"
  if timeout 900 node ../tools/verify-pack/make.js "$CAD_OUT/verify-pack" ../dist-offline/index.html > "$CAD_OUT/verify-pack.log" 2>&1; then echo "ok   verify-pack (作成)"; else echo "FAIL verify-pack (作成)"; tail -15 "$CAD_OUT/verify-pack.log"; fail=1; fi
  for v in validate1 validate2 validate3 validate4 validate5 validate6 validate7 validate8 validate9; do
    out=$($PY -I $v.py 2>&1 | tail -1)
    if [ "$out" = "ALL OK: True" ]; then echo "ok   $v"; else echo "FAIL $v: $out"; fail=1; fi
  done
else
  echo "skip validate1-4 (BROWSER=$BROWSER。出力検証は chromium で実行)"
fi
[ $fail = 0 ] && echo "ALL PASS" || echo "SOME FAILED"; exit $fail
