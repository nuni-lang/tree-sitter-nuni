(value_declaration
  body: (_) @function.inside) @function.around
(lambda
  body: (_) @function.inside) @function.around

(type_alias
  type: (_) @class.inside) @class.around
(custom_type) @class.around
(class_declaration) @class.around
(instance_declaration) @class.around

(value_declaration
  parameter: (_) @parameter.inside @parameter.around)
(lambda
  parameter: (_) @parameter.inside @parameter.around)
(call
  argument: (_) @parameter.inside @parameter.around)
(list
  (expression) @entry.inside @entry.around)
(field
  value: (_) @entry.inside) @entry.around
(branch
  body: (_) @entry.inside) @entry.around

(line_comment) @comment.inside
(line_comment)+ @comment.around
[ (block_comment) (doc_comment) ] @comment.inside @comment.around
