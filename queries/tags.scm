(module_header name: (module_name) @name) @definition.module
(source_file (value_declaration name: (lower_name) @name) @definition.function)
(type_alias name: (upper_name) @name) @definition.type
(custom_type name: (upper_name) @name) @definition.type
(class_declaration name: (upper_name) @name) @definition.interface

(call function: (variable (lower_name) @name)) @reference.call
(type_name (upper_name) @name) @reference.type
(instance_declaration head: (constraint class: (type_name (upper_name) @name))) @reference.implementation
