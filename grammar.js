/// <reference types="tree-sitter-cli/dsl" />
// @ts-check

// The grammar of nuni, after docs/spec of the compiler. Layout, a `-` that negates, and what is
// inside comments and strings are the scanner's (src/scanner.c).

const LOWER = /[a-z\p{Ll}][\p{L}0-9_]*/u;
const UPPER = /[A-Z\p{Lu}\p{Lt}][\p{L}0-9_]*/u;
const FIELD = /[a-z\p{Ll}][\p{L}0-9_]*/u;

/** One or more, with commas between. */
const commas = (rule) => seq(rule, repeat(seq(",", rule)));

/** The items of a block: each begins at the column of the first. */
const block = ($, item) =>
  seq($._block_open, item, repeat(seq($._next_item, item)), optional($._next_item), $._block_close);

// A program is most often read while it is written, and what is missing in one place should not take the
// colors of all that follows. So where a line can end too early, the grammar has `_unfinished`: the scanner
// gives it where the next line belongs to something else.
const orUnfinished = ($, rule) => choice(rule, $._unfinished);

module.exports = grammar({
  name: "nuni",

  externals: ($) => [
    $._next_item,
    $._block_open,
    $._block_close,
    $._negation,
    $._argument_negation,
    $._comment_body,
    $._string_text,
    $._multiline_text,
    $._unfinished,
    $._error,
  ],

  extras: ($) => [/[ \r\n]/, $.line_comment, $.block_comment, $.doc_comment],

  word: ($) => $.lower_name,

  // The words that are never names of values. Fields may have these names.
  reserved: {
    global: () => ["if", "then", "else", "case", "of", "let", "in", "do"],
    none: () => [],
  },

  // The start of a line of a `do` and that of a condition is a pattern only if `<-` follows it.
  conflicts: ($) => [
    [$.variable, $.variable_pattern],
    [$._literal, $.literal_pattern],
    [$.unit, $.unit_pattern],
    [$.list, $.list_pattern],
    [$.record, $.record_pattern],
    [$._term, $.constructor_pattern],
    [$._term, $._applied_constructor_pattern],
    [$.prefix_pattern, $._literal],
    [$._negative_pattern, $._literal],
    // What stands before a type is its context only if `=>` follows it.
    [$.constraint, $.type_application],
    [$._upper_path, $.class_declaration],
  ],

  supertypes: ($) => [$.expression, $.pattern, $.type],

  rules: {
    source_file: ($) =>
      optional(seq($._item, repeat(seq($._next_item, $._item)), optional($._next_item))),

    _item: ($) =>
      choice(
        $.module_header,
        $.import,
        $.infix_declaration,
        $.type_annotation,
        $.value_declaration,
        $.destructuring,
        $.type_alias,
        $.custom_type,
        $.class_declaration,
        $.instance_declaration,
      ),

    // Modules

    module_header: ($) =>
      seq("module", field("name", $.module_name), "exposing", field("exposing", $.exposing_list)),

    module_name: ($) =>
      seq($.upper_name, repeat(seq($._dot, alias($._upper_after_dot, $.upper_name)))),

    import: ($) =>
      seq(
        "import",
        field("name", $.module_name),
        optional(seq("as", field("alias", $.upper_name))),
        optional(seq("exposing", field("exposing", $.exposing_list))),
      ),

    exposing_list: ($) => seq("(", choice("..", commas($._exposed)), ")"),

    _exposed: ($) => choice($.exposed_value, $.exposed_type, $.exposed_operator),
    exposed_value: ($) => $.lower_name,
    exposed_type: ($) => seq($.upper_name, optional(seq("(", "..", ")"))),
    exposed_operator: ($) => seq("(", alias($._operator_name, $.operator), ")"),

    infix_declaration: ($) =>
      seq(
        "infix",
        field("associativity", choice("left", "right", "non")),
        field("precedence", $.integer),
        "(",
        field("operator", alias($._operator_name, $.operator)),
        ")",
        "=",
        field("function", $.lower_name),
      ),

    // Declarations

    type_annotation: ($) =>
      seq(field("name", $._declared_name), ":", field("type", orUnfinished($, $._qualified_type))),

    value_declaration: ($) =>
      seq(
        field("name", $._declared_name),
        repeat(field("parameter", $._pattern_term)),
        "=",
        field("body", orUnfinished($, $.expression)),
      ),

    // At the start of a declaration these are words of the grammar, unless they are what is declared.
    _declared_name: ($) =>
      choice(
        $.lower_name,
        alias(
          prec(-1, choice("module", "import", "type", "class", "instance", "infix")),
          $.lower_name,
        ),
      ),

    destructuring: ($) =>
      seq(field("pattern", $._destructured), "=", field("value", orUnfinished($, $.expression))),

    type_alias: ($) =>
      seq(
        "type",
        "alias",
        field("name", $.upper_name),
        repeat(field("variable", $.lower_name)),
        "=",
        field("type", orUnfinished($, $.type)),
      ),

    custom_type: ($) =>
      seq(
        "type",
        field("name", $.upper_name),
        repeat(field("variable", $.lower_name)),
        "=",
        $.variant,
        repeat(seq("|", $.variant)),
        optional($.deriving),
      ),

    variant: ($) => seq(field("name", $.upper_name), repeat(field("argument", $._type_term))),

    deriving: ($) => seq("deriving", "(", commas(field("class", $.type_name)), ")"),

    class_declaration: ($) =>
      seq(
        "class",
        optional($.context),
        field("name", $.upper_name),
        field("variable", $.lower_name),
        optional(seq("where", block($, choice($.type_annotation, $.value_declaration)))),
      ),

    instance_declaration: ($) =>
      seq(
        "instance",
        optional($.context),
        field("head", $.constraint),
        optional(seq("where", block($, $.value_declaration))),
      ),

    // Types

    _qualified_type: ($) => seq(optional($.context), $.type),

    context: ($) =>
      seq(choice($.constraint, seq("(", $.constraint, repeat1(seq(",", $.constraint)), ")")), "=>"),

    constraint: ($) => seq(field("class", $.type_name), field("argument", $._type_term)),

    type: ($) => choice($._type_operand, $.function_type),

    function_type: ($) => seq($._type_operand, repeat1(seq("->", $._type_operand))),

    _type_operand: ($) => choice($._type_term, $.type_application),

    type_application: ($) =>
      seq(
        field("constructor", choice($.type_name, $.type_variable)),
        repeat1(field("argument", $._type_term)),
      ),

    _type_term: ($) =>
      choice(
        $.type_name,
        $.type_variable,
        $.unit_type,
        $.parenthesized_type,
        $.tuple_type,
        $.record_type,
      ),

    type_name: ($) => $._upper_path,
    type_variable: ($) => $.lower_name,
    unit_type: () => seq("(", ")"),
    parenthesized_type: ($) => seq("(", $.type, ")"),
    tuple_type: ($) => seq("(", $.type, repeat1(seq(",", $.type)), ")"),
    record_type: ($) =>
      seq("{", optional(seq(optional(seq(field("base", $.type_variable), "|")), commas($.field_type))), "}"),
    field_type: ($) => seq(field("name", $._field_name), ":", field("type", $.type)),

    // Patterns

    pattern: ($) => choice($._one_pattern, $.or_pattern),

    or_pattern: ($) => seq($._one_pattern, repeat1(seq("|", $._one_pattern))),

    _one_pattern: ($) => choice($._beginning, $.cons_pattern, $.as_pattern),

    as_pattern: ($) =>
      seq(choice($._beginning, $.cons_pattern), "as", field("name", $.lower_name)),

    cons_pattern: ($) => seq($._beginning, repeat1(seq("::", $._beginning))),

    // How a text begins, and a name for the rest of it.
    _beginning: ($) => choice($._pattern_part, $.prefix_pattern),
    prefix_pattern: ($) =>
      seq(field("prefix", $.string), "++", field("rest", choice($.variable_pattern, $.wildcard))),

    _pattern_part: ($) =>
      choice($._pattern_term, alias($._applied_constructor_pattern, $.constructor_pattern)),

    _applied_constructor_pattern: ($) =>
      seq(field("constructor", $.constructor), repeat1(field("argument", $._pattern_term))),

    // No declaration can begin with a `-`, so a negative number is not in `_destructured`: the scanner would be
    // asked for one there, and would find the start of that declaration once more.
    _pattern_term: ($) =>
      choice($.variable_pattern, $._destructured, alias($._negative_pattern, $.literal_pattern)),

    // A pattern that is no name alone.
    _destructured: ($) =>
      choice(
        $.wildcard,
        $.constructor_pattern,
        $.literal_pattern,
        $.unit_pattern,
        $.parenthesized_pattern,
        $.tuple_pattern,
        $.list_pattern,
        $.record_pattern,
      ),

    variable_pattern: ($) => $.lower_name,
    wildcard: () => "_",
    constructor_pattern: ($) => field("constructor", $.constructor),
    literal_pattern: ($) => choice($.integer, $.string, $.char),
    _negative_pattern: ($) =>
      seq(alias(choice($._negation, $._argument_negation), "-"), $.integer),
    unit_pattern: () => seq("(", ")"),
    parenthesized_pattern: ($) => seq("(", $.pattern, ")"),
    tuple_pattern: ($) => seq("(", $.pattern, repeat1(seq(",", $.pattern)), ")"),
    list_pattern: ($) => seq("[", optional(commas($.pattern)), "]"),
    record_pattern: ($) => seq("{", optional(commas($.field_pattern)), "}"),
    // `{ name }` is `{ name = name }`, as in a record.
    field_pattern: ($) =>
      choice(
        seq(field("name", $._field_name), "=", field("pattern", $.pattern)),
        field("pattern", $.variable_pattern),
      ),

    // Expressions

    expression: ($) => choice($._operand, $._open_ended, $.binary),

    // These go on as far as they can, so only what comes last in a chain of operators is one.
    _open_ended: ($) => choice($.let, $.if, $.case, $.lambda, $.do),

    binary: ($) =>
      seq($._operand, repeat(seq($.operator, $._operand)), $.operator, choice($._operand, $._open_ended)),

    operator: ($) => choice($._operator, "::", "++"),

    _operand: ($) => choice($._term, $.negation, $.call),

    call: ($) =>
      seq(
        field("function", choice($._term, $.negation)),
        repeat1(field("argument", choice($._term, alias($._negated_argument, $.negation)))),
      ),

    negation: ($) => seq(alias($._negation, "-"), $._term),
    _negated_argument: ($) => seq(alias($._argument_negation, "-"), $._term),

    _term: ($) => choice($._accessible, $.constructor, $._literal, $.list, $.accessor),

    _accessible: ($) =>
      choice(
        $.variable,
        $.record,
        $.record_update,
        $.unit,
        $.operator_reference,
        $.parenthesized,
        $.tuple,
        $.access,
      ),

    variable: ($) =>
      choice($.lower_name, seq($._qualifier, alias($._lower_after_dot, $.lower_name))),

    constructor: ($) => $._upper_path,

    access: ($) =>
      seq(
        field("record", $._accessible),
        alias($._dot, "."),
        field("field", alias($._lower_after_dot, $.field_name)),
      ),

    accessor: ($) => seq(".", alias($._lower_after_dot, $.field_name)),

    _literal: ($) => choice($.integer, $.float, $.string, $.char),

    unit: () => seq("(", ")"),
    operator_reference: ($) => seq("(", alias($._operator_name, $.operator), ")"),
    parenthesized: ($) => seq("(", $.expression, ")"),
    tuple: ($) => seq("(", $.expression, repeat1(seq(",", $.expression)), ")"),
    list: ($) => seq("[", optional(commas($.expression)), "]"),

    record: ($) => seq("{", optional(commas($.field)), "}"),
    record_update: ($) => seq("{", field("record", $.variable), "|", commas($.field), "}"),
    // `{ name }` is `{ name = name }`.
    field: ($) =>
      choice(
        seq(field("name", $._field_name), "=", field("value", $.expression)),
        field("value", $.variable),
      ),

    if: ($) =>
      seq(
        "if",
        field("condition", $.expression),
        "then",
        field("then", orUnfinished($, $.expression)),
        orUnfinished($, seq("else", field("else", orUnfinished($, $.expression)))),
      ),

    case: ($) => seq("case", field("subject", $.expression), "of", orUnfinished($, block($, $.branch))),
    branch: ($) =>
      seq(
        field("pattern", $.pattern),
        optional($.guard),
        "->",
        field("body", orUnfinished($, $.expression)),
      ),
    guard: ($) => seq("if", commas(choice(field("condition", $.expression), $.match))),
    match: ($) => seq(field("pattern", $.pattern), "<-", field("value", $.expression)),

    let: ($) => 
      seq(
        "let",
        orUnfinished(
          $,
          seq($._definitions, orUnfinished($, seq("in", field("body", orUnfinished($, $.expression))))),
        ),
      ),
    _definitions: ($) =>
      block($, choice($.type_annotation, $.value_declaration, $.destructuring)),

    lambda: ($) =>
      seq("\\", repeat1(field("parameter", $._pattern_term)), "->", field("body", $.expression)),

    do: ($) =>
      seq(
        "do",
        orUnfinished(
          $,
          seq(
            $._block_open,
            repeat(seq(choice($.bind, $.do_let, $.expression), $._next_item)),
            choice(field("result", $.expression), $.bind),
            optional($._next_item),
            $._block_close,
          ),
        ),
      ),
    bind: ($) => seq(field("pattern", $.pattern), "<-", field("step", orUnfinished($, $.expression))),
    do_let: ($) => seq("let", $._definitions),

    // Names

    lower_name: () => LOWER,
    upper_name: () => UPPER,

    // Within a path nothing stands between a name and its dots.
    _dot: () => token.immediate(prec(1, ".")),
    _upper_after_dot: () => token.immediate(UPPER),
    _lower_after_dot: () => token.immediate(FIELD),

    _qualifier: ($) =>
      choice(
        seq(alias($.upper_name, $.qualifier), $._dot),
        seq($._qualifier, alias($._upper_after_dot, $.qualifier), $._dot),
      ),
    _upper_path: ($) =>
      choice($.upper_name, seq($._qualifier, alias($._upper_after_dot, $.upper_name))),

    _field_name: ($) => reserved("none", alias($.lower_name, $.field_name)),

    // Any run of these characters, but for the words of the grammar, `=`, `|`, `:`, `->`, `=>` and `<-`, and
    // but for those that start with `.`, which starts an accessor.
    _operator: () =>
      token(
        choice(
          /[+\/*>&^?%!][-+\/*=<>:&|^?%!.]*/,
          /[=:|][-+\/*=<:&|^?%!.][-+\/*=<>:&|^?%!.]*/,
          /[:|]>[-+\/*=<>:&|^?%!.]*/,
          /=>[-+\/*=<>:&|^?%!.]+/,
          /-([-+\/*=<:&|^?%!.][-+\/*=<>:&|^?%!.]*|>[-+\/*=<>:&|^?%!.]+)?/,
          /<([+\/*=<>:&|^?%!.][-+\/*=<>:&|^?%!.]*|-[-+\/*=<>:&|^?%!.]+)?/,
        ),
      ),
    _operator_name: () => token(/[-+\/*=<>:&|^?%!.]+/),

    // Literals

    integer: () => /0x[0-9a-fA-F]+|[0-9]+/,
    float: () => /[0-9]+(\.[0-9]+([eE][+-]?[0-9]+)?|[eE][+-]?[0-9]+)/,
    char: ($) =>
      seq("'", choice(token.immediate(/[^'\\\n]/), $.escape), token.immediate("'")),
    string: ($) =>
      choice(
        seq('"', repeat(choice($._string_text, $.escape)), token.immediate('"')),
        seq('"""', repeat(choice($._multiline_text, $.escape)), token.immediate('"""')),
      ),
    escape: () => token.immediate(/\\(u\{[0-9a-fA-F]+\}|[^u\n])/),

    // Comments

    line_comment: () => token(prec(2, /--[^\n]*/)),
    block_comment: ($) => seq("{-", $._comment_body),
    doc_comment: ($) => seq("{-|", $._comment_body),
  },
});
