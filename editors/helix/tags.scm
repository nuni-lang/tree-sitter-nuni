; Helix: symbols without a language server.
(module_header name: (module_name) @name) @definition.module
(source_file (value_declaration name: (lower_name) @name) @definition.function)
(type_alias name: (upper_name) @name) @definition.type
(custom_type name: (upper_name) @name) @definition.type
(class_declaration name: (upper_name) @name) @definition.interface
