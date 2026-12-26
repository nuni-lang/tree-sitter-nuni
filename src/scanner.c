// What a parser of single tokens cannot see: where the blocks of nuni begin, go on and end, whether
// a `-` negates, and the text of comments, which nest, and of strings.
//
// A block (`of`, `let`, `do`, `where`) keeps the column of its first item. A line that starts at that
// column is the next item, one left of it ends the block, and one right of it goes on. The file itself
// is a block at column 0. These tokens are empty and stand before the space and comments that lead to
// the line, so a comment above a declaration is not part of the one before it.

#include "tree_sitter/array.h"
#include "tree_sitter/parser.h"

#include <string.h>

enum Token {
  NEXT_ITEM,
  BLOCK_OPEN,
  BLOCK_CLOSE,
  NEGATION,
  ARGUMENT_NEGATION,
  COMMENT_BODY,
  STRING_TEXT,
  MULTILINE_TEXT,
  UNFINISHED, // Something is missing here, and the next line is not its.
  ERROR, // Never in the grammar: valid only while the parser recovers, when all are.
};

typedef Array(uint16_t) Columns;

void *tree_sitter_nuni_external_scanner_create(void) {
  Columns *columns = ts_malloc(sizeof(Columns));
  array_init(columns);
  return columns;
}

void tree_sitter_nuni_external_scanner_destroy(void *payload) {
  array_delete((Columns *)payload);
  ts_free(payload);
}

unsigned tree_sitter_nuni_external_scanner_serialize(void *payload, char *buffer) {
  Columns *columns = payload;
  unsigned most = TREE_SITTER_SERIALIZATION_BUFFER_SIZE / sizeof(uint16_t);
  unsigned count = columns->size < most ? columns->size : most;
  if (count > 0) memcpy(buffer, columns->contents, count * sizeof(uint16_t));
  return count * sizeof(uint16_t);
}

void tree_sitter_nuni_external_scanner_deserialize(void *payload, const char *buffer, unsigned length) {
  Columns *columns = payload;
  array_clear(columns);
  unsigned count = length / sizeof(uint16_t);
  if (count == 0) return;
  array_reserve(columns, count);
  memcpy(columns->contents, buffer, length);
  columns->size = count;
}

static void advance(TSLexer *lexer) { lexer->advance(lexer, false); }

static uint32_t indent_of(const Columns *columns) {
  return columns->size > 0 ? *array_back(columns) : 0;
}

static bool is_name(int32_t c) {
  return (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9') || c == '_' || c > 127;
}

// Goes past the rest of a block comment and what it nests. Its `{-` is read.
static void skip_block_comment(TSLexer *lexer) {
  for (unsigned depth = 1; depth > 0 && !lexer->eof(lexer);) {
    int32_t c = lexer->lookahead;
    advance(lexer);
    if (c == '{' && lexer->lookahead == '-') {
      advance(lexer);
      depth++;
    } else if (c == '-' && lexer->lookahead == '}') {
      advance(lexer);
      depth--;
    }
  }
}

static bool text(TSLexer *lexer, bool multiline) {
  bool any = false;
  for (;; any = true) {
    int32_t c = lexer->lookahead;
    lexer->mark_end(lexer);
    if (c == '\\' || lexer->eof(lexer) || (c == '\n' && !multiline)) return any;
    if (c == '"') {
      if (!multiline) return any;
      advance(lexer);
      if (lexer->lookahead != '"') continue;
      advance(lexer);
      if (lexer->lookahead == '"') return any;
      continue;
    }
    advance(lexer);
  }
}

// Whether here is what no line of a block starts with, and what may end one within its line. After it
// the lexer may have gone on.
static bool at_closer(TSLexer *lexer) {
  static const char *const words[] = {"then", "else", "of", "in"};
  int32_t c = lexer->lookahead;
  if (c == ')' || c == ']' || c == '}' || c == ',') return true;
  if (c != 't' && c != 'e' && c != 'o' && c != 'i') return false;
  char word[5] = {0};
  for (unsigned n = 0; is_name(lexer->lookahead); n++) {
    if (n == 4 || lexer->lookahead > 127) return false;
    word[n] = (char)lexer->lookahead;
    advance(lexer);
  }
  for (unsigned i = 0; i < 4; i++) {
    if (strcmp(word, words[i]) == 0) return true;
  }
  return false;
}

static bool starts_term(int32_t c) {
  return is_name(c) || c == '(' || c == '[' || c == '{' || c == '"' || c == '\'' || c == '.';
}

bool tree_sitter_nuni_external_scanner_scan(void *payload, TSLexer *lexer, const bool *valid) {
  Columns *columns = payload;
  bool recovering = valid[ERROR];

  if (!recovering && valid[COMMENT_BODY]) {
    skip_block_comment(lexer);
    lexer->result_symbol = COMMENT_BODY;
    return true;
  }
  if (!recovering && (valid[STRING_TEXT] || valid[MULTILINE_TEXT])) {
    lexer->result_symbol = valid[STRING_TEXT] ? STRING_TEXT : MULTILINE_TEXT;
    return text(lexer, valid[MULTILINE_TEXT]);
  }

  lexer->mark_end(lexer);
  bool space = false, fresh_line = false, comments = false;
  int32_t before = 0; // What was read to see if a comment starts, if none does.
  uint32_t column = 0, returns = 0; // A carriage return counts for no column.
  for (;;) {
    while (lexer->lookahead == ' ' || lexer->lookahead == '\r' || lexer->lookahead == '\n') {
      space = true;
      fresh_line |= lexer->lookahead == '\n';
      if (lexer->lookahead == '\n') returns = 0;
      if (lexer->lookahead == '\r') returns++;
      // An empty token is ignored while recovering, so there it has the space before it.
      lexer->advance(lexer, !recovering);
    }
    if (recovering && !comments) lexer->mark_end(lexer);
    if (lexer->eof(lexer)) break;
    column = lexer->get_column(lexer);
    column -= returns < column ? returns : column;
    // A comment on the line of what is before it belongs there.
    int32_t c = lexer->lookahead;
    bool look = fresh_line || valid[BLOCK_OPEN];
    if (!look || (c != '-' && c != '{')) break;
    advance(lexer);
    before = c;
    if (lexer->lookahead != '-') break;
    advance(lexer);
    comments = true;
    before = 0;
    if (c == '-') {
      while (lexer->lookahead != '\n' && !lexer->eof(lexer)) advance(lexer);
    } else {
      skip_block_comment(lexer);
    }
  }

  uint32_t indent = indent_of(columns);
  if (recovering) {
    // Every declaration is a new start.
    if (!fresh_line || column != 0 || lexer->eof(lexer)) return false;
    array_clear(columns);
    lexer->result_symbol = NEXT_ITEM;
    return true;
  }
  bool end = lexer->eof(lexer) && before == 0;
  if (valid[BLOCK_OPEN] && !end && column > indent) {
    array_push(columns, (uint16_t)(column < UINT16_MAX ? column : UINT16_MAX));
    lexer->result_symbol = BLOCK_OPEN;
    return true;
  }
  if (valid[UNFINISHED] && !valid[NEXT_ITEM] && !valid[BLOCK_CLOSE] && (end || (fresh_line && column <= indent))) {
    // An `else` or an `in` may be just what is waited for, unless an expression or a block is.
    bool waits = !valid[NEGATION] && !valid[BLOCK_OPEN];
    if (waits && !end && before == 0 && at_closer(lexer)) return false;
    lexer->result_symbol = UNFINISHED;
    return true;
  }
  // An item may be unfinished, so what is left of a block closes it even where the parser expects more.
  bool closes = valid[BLOCK_CLOSE] || (!valid[NEXT_ITEM] && !valid[BLOCK_OPEN]);
  if (closes && columns->size > 0 && (end || (fresh_line && column < indent))) {
    (void)array_pop(columns);
    lexer->result_symbol = BLOCK_CLOSE;
    return true;
  }
  if (end) return false;
  // Column 0 always starts a declaration, whatever is unfinished above it. What the parser expects does
  // not matter: it recovers best where it is told.
  if (fresh_line && column == 0) {
    array_clear(columns);
    lexer->result_symbol = NEXT_ITEM;
    return true;
  }
  if (valid[NEXT_ITEM] && !valid[BLOCK_CLOSE]) {
    // Blocks that the parser left while recovering.
    while (fresh_line && columns->size > 0 && column < indent_of(columns)) (void)array_pop(columns);
    indent = indent_of(columns);
  }
  bool minus = before == '-' || (before == 0 && lexer->lookahead == '-');
  bool closer = before == 0 && !minus && (valid[NEXT_ITEM] || valid[BLOCK_CLOSE]) && at_closer(lexer);
  if (closer && valid[BLOCK_CLOSE] && columns->size > 0) {
    (void)array_pop(columns);
    lexer->result_symbol = BLOCK_CLOSE;
    return true;
  }
  if (valid[NEXT_ITEM] && fresh_line && column == indent && !closer) {
    lexer->result_symbol = NEXT_ITEM;
    return true;
  }
  // `-x` where an expression starts, and `f -x`, but neither `a - x` nor `a-x`.
  if (comments || !minus) return false;
  if (!valid[NEGATION] && !(valid[ARGUMENT_NEGATION] && space)) return false;
  if (before == 0) advance(lexer);
  if (!starts_term(lexer->lookahead)) return false;
  lexer->result_symbol = valid[NEGATION] ? NEGATION : ARGUMENT_NEGATION;
  // The `-` alone.
  lexer->mark_end(lexer);
  return true;
}
