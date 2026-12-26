#!/usr/bin/env python3
"""Compares this grammar's trees with those of the compiler, over the .nuni files of a directory.

    test/compare.py NUNI DIRECTORY [--show N]

NUNI is the compiler. Files it finds no syntax error in must parse here without one, and must have
the same nodes in the same order.
"""

import argparse
import concurrent.futures
import pathlib
import re
import subprocess
import tempfile

# Names here, and the compiler's.
SAME = {
    "module_header": "ModuleHeader", "module_name": "ModuleName", "import": "Import", "infix_declaration": "InfixDecl",
    "exposing_list": "Exposing", "exposed_value": "ExposedName", "exposed_type": "ExposedName", "exposed_operator": "ExposedOperator",
    "type_annotation": "Annotation", "value_declaration": "ValueDecl", "destructuring": "LetDestructure",
    "type_alias": "TypeAlias", "custom_type": "CustomType", "variant": "Variant", "deriving": "Deriving",
    "class_declaration": "ClassDecl", "instance_declaration": "InstanceDecl", "context": "Context", "constraint": "Constraint",
    "function_type": "TArrow", "type_variable": "TVar", "type_name": "TCon", "type_application": "TApp", "unit_type": "TUnit",
    "parenthesized_type": "TParen", "tuple_type": "TTuple", "record_type": "TRecord", "field_type": "TField",
    "as_pattern": "PAs", "cons_pattern": "PCons", "constructor_pattern": "PCtor", "variable_pattern": "PVar",
    "wildcard": "PAnything", "literal_pattern": "PLiteral", "unit_pattern": "PUnit", "parenthesized_pattern": "PParen",
    "tuple_pattern": "PTuple", "list_pattern": "PList", "record_pattern": "PRecord",
    "variable": "EVar", "constructor": "EVar", "integer": "ELiteral", "float": "ELiteral", "string": "ELiteral", "char": "ELiteral",
    "binary": "EBinOps", "operator": "Operator", "call": "ECall", "negation": "ENegate", "access": "EAccess", "accessor": "EAccessor",
    "unit": "EUnit", "operator_reference": "EOperatorRef", "parenthesized": "EParen", "tuple": "ETuple", "list": "EList",
    "record": "ERecord", "record_update": "ERecordUpdate", "field": "EField", "if": "EIf", "case": "ECase", "branch": "CaseBranch",
    "let": "ELet", "lambda": "ELambda", "do": "EDo", "bind": "DoBind", "do_let": "DoLet",
}  # fmt: skip
# Not a node of the compiler's when under one of these.
WITHIN = {
    "constructor": {"constructor_pattern"}, "integer": {"literal_pattern", "infix_declaration"}, "string": {"literal_pattern"},
    "char": {"literal_pattern"}, "operator": {"operator_reference", "infix_declaration", "exposed_operator"},
    "type_name": {"constraint:class", "deriving", "type_application:constructor"}, "type_variable": {"record_type:base", "type_application:constructor"},
    "variable_pattern": {"record_pattern"}, "variable": {"record_update:record"}, "if": {"if:else"},
}  # fmt: skip
# What these files are about is known to differ: a carriage return within a line, a NUL, an operator that a
# comment touches, and a `<-` where no `do` can have it.
KNOWN = {
    "expr-negated-argument-cr", "expr-operator-with-comment-chars", "nul-in-comments", "do-misaligned", "do-arrow-outside",
}  # fmt: skip
# The compiler's nodes that have no counterpart, or are named by another here.
SKIPPED = {"File", "Eof", "ExposeAll", "ImportAlias"}


def ours(tree):
    """Each node's name, in order, as the compiler says it."""
    out, above = [], []
    for line in tree.splitlines():
        m = re.match(r"( *)(?:(\w+): )?\((\w+|MISSING)", line)
        if not m:
            continue
        depth, field, name = len(m[1]) // 2, m[2], m[3]
        above[depth:] = [name]
        over = above[depth - 1] if depth else ""
        # An application is a `TCon` with its arguments, or the `TApp` of a variable.
        if name in SAME and not {over, f"{over}:{field}"} & WITHIN.get(name, set()):
            out.append(SAME[name])
        elif name == "type_name" and over == "type_application" and field == "constructor":
            out[-1] = "TCon"
    return out


def theirs(tree):
    """The same, of the compiler's tree. There an annotation is part of the definition after it, and here it comes before."""
    names, waiting = [], None  # The depth of a definition whose annotation is being read.
    lines = [re.match(r"( *)(\w+)", line) for line in tree.splitlines()]
    nodes = [(len(m[1]) // 2, m[2]) for m in lines if m and m[2] not in SKIPPED]
    for i, (depth, name) in enumerate(nodes):
        if waiting is not None and depth <= waiting + 1 and name != "Annotation":
            names.append("ValueDecl")
            waiting = None
        if name == "ValueDecl" and nodes[i + 1 : i + 2] == [(depth + 1, "Annotation")]:
            waiting = depth
        else:
            names.append(name)
    return names


def run(*command):
    return subprocess.run(command, capture_output=True, text=True)


def main():
    options = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    options.add_argument("nuni")
    options.add_argument("directory", type=pathlib.Path)
    options.add_argument("--show", type=int, default=10)
    o = options.parse_args()
    files = [str(f) for f in sorted(o.directory.rglob("*.nuni")) if not {"target", ".nuni"} & set(f.parts) and f.stem not in KNOWN]
    with concurrent.futures.ThreadPoolExecutor(4) as pool:
        dumps = list(pool.map(lambda f: run(o.nuni, "dump", "cst", f), files))
    good = [(f, d.stdout) for f, d in zip(files, dumps) if d.returncode == 0 and not d.stderr]
    wrong = []
    with tempfile.NamedTemporaryFile("w", suffix=".txt") as paths:
        paths.write("\n".join(f for f, _ in good))
        paths.flush()
        out = run("tree-sitter", "parse", "--paths", paths.name).stdout
    # Each file's tree, one after the other.
    trees = re.split(r"^(?=\((?:source_file|ERROR))", out, flags=re.M)[1:]
    assert len(trees) == len(good), (len(trees), len(good))
    for (file, dump), tree in zip(good, trees):
        a, b = ours(tree), theirs(dump)
        error = re.search(r"\((ERROR|MISSING).*", tree)
        if error:
            wrong.append((file, error[0]))
        elif a != b:
            i = next((i for i, (x, y) in enumerate(zip(a, b)) if x != y), min(len(a), len(b)))
            wrong.append((file, f"{a[max(0, i - 3) : i + 4]} here, {b[max(0, i - 3) : i + 4]} there"))
    for file, what in wrong[: o.show]:
        print(f"{file}: {what}")
    print(f"{len(files)} files, {len(good)} without syntax errors, {len(wrong)} differ")
    return bool(wrong)


if __name__ == "__main__":
    raise SystemExit(main())
