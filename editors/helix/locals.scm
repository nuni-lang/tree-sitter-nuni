[
  (value_declaration)
  (lambda)
  (let)
  (do)
  (branch)
] @local.scope

(variable_pattern (lower_name) @local.definition.variable.parameter)
(as_pattern name: (lower_name) @local.definition.variable.parameter)

(variable . (lower_name) @local.reference)
