; No two patterns capture the same node, so it does not matter which of them an editor prefers.

[
  "module"
  "exposing"
  "as"
  "type"
  "alias"
  "class"
  "instance"
  "where"
  "deriving"
  "infix"
  "left"
  "right"
  "non"
  "let"
  "in"
  "do"
] @keyword

"import" @keyword.control.import
[ "if" "then" "else" "case" "of" ] @keyword.control.conditional

[
  "="
  "|"
  "->"
  "=>"
  "<-"
  ":"
  "\\"
  "::"
  "++"
  "-"
  ".."
  (operator)
] @operator

[ "(" ")" "[" "]" "{" "}" ] @punctuation.bracket
[ "," "." ] @punctuation.delimiter

; Names
(module_name (upper_name) @namespace)
(import alias: (upper_name) @namespace)
(qualifier) @namespace

(value_declaration name: (lower_name) @function)
(type_annotation name: (lower_name) @function)
(infix_declaration function: (lower_name) @function)
(exposed_value (lower_name) @function)
(call function: (variable (lower_name) @function))

(variable_pattern (lower_name) @variable.parameter)
(as_pattern name: (lower_name) @variable.parameter)
(wildcard) @variable.builtin
(field_name) @variable.other.member

(constructor (upper_name) @constructor)
(variant name: (upper_name) @constructor)

; Types
(type_name (upper_name) @type)
(type_alias name: (upper_name) @type)
(custom_type name: (upper_name) @type)
(class_declaration name: (upper_name) @type)
(exposed_type (upper_name) @type)
(type_variable (lower_name) @type.parameter)
(type_alias variable: (lower_name) @type.parameter)
(custom_type variable: (lower_name) @type.parameter)
(class_declaration variable: (lower_name) @type.parameter)

; Literals
[ (integer) (float) ] @constant.numeric
(string) @string
(char) @constant.character
(escape) @constant.character.escape

(line_comment) @comment.line
(block_comment) @comment.block
(doc_comment) @comment.block.documentation
