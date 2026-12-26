[
  (value_declaration)
  (type_alias)
  (custom_type)
  (class_declaration)
  (instance_declaration)
  (destructuring)
  (case)
  (branch)
  (if)
  (let)
  (do)
  (lambda)
  (bind)
  (field)
] @indent

; What goes on below the line it starts on
([
  (value_declaration)
  (destructuring)
  (custom_type)
  (class_declaration)
  (instance_declaration)
  (case)
  (branch)
  (if)
  (let)
  (do)
] @extend
  (#not-one-line? @extend))

; A line that ends in one of these is not finished, whatever the parser made of it.
[
  "of"
  "then"
  "else"
  "where"
  "do"
  "let"
  "="
  "->"
  "<-"
] @indent @extend

"in" @extend

[
  "in"
  ")"
  "]"
  "}"
] @outdent
