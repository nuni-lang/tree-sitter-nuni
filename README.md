# tree-sitter-nuni

The [Tree-sitter](https://tree-sitter.github.io) grammar of [nuni](https://github.com/nuni-lang), for colors,
indentation, folds, symbols and selection by syntax in editors.

## Helix

1. Append [editors/helix/languages.toml](editors/helix/languages.toml) to `~/.config/helix/languages.toml`.
2. Copy the queries, `editors/helix/*.scm`, to `~/.config/helix/runtime/queries/nuni/`.
3. Run `hx --grammar fetch` and `hx --grammar build`.

`hx --health nuni` shows whether all of it is found. The language server is `nuni lsp`, so `nuni` must be on
the path.

## Other editors

The queries in [queries](queries) use the common capture names.

## Working on it

`grammar.js` is the grammar. `src/scanner.c` has what a grammar cannot say: the blocks that indentation makes,
comments that nest, and a `-` that negates. The rest of `src` is generated.

```sh
tree-sitter generate                    # after a change to grammar.js
tree-sitter test                        # test/corpus and test/highlight
test/compare.py NUNI DIRECTORY          # the same trees as the compiler, for each .nuni file there
```

What is half written is part of the grammar where it can be (`_unfinished`), so that a definition without its
body does not take the colors of the next.
