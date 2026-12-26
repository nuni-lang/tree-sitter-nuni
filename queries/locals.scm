[
  (value_declaration)
  (lambda)
  (let)
  (do)
  (branch)
] @local.scope

(value_declaration name: (lower_name) @local.definition)
(variable_pattern (lower_name) @local.definition)
(as_pattern name: (lower_name) @local.definition)

(variable . (lower_name) @local.reference)
