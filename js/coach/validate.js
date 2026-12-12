export function validate(value, schema, root = schema, path = '$') {
    if (schema.$ref) {
        const m = /^#\/\$defs\/(.+)$/.exec(schema.$ref);
        if (!m || !root.$defs || !root.$defs[m[1]])
            return [`${path}: unknown $ref ${schema.$ref}`];
        return validate(value, root.$defs[m[1]], root, path);
    }
    const errs = [];
    const kind = (v) => (v === null ? 'null' : Array.isArray(v) ? 'array' : Number.isInteger(v) ? 'integer' : typeof v);
    if (schema.type) {
        const types = Array.isArray(schema.type) ? schema.type : [schema.type], k = kind(value);
        if (!types.some((t) => t === k || (t === 'number' && k === 'integer')))
            return [`${path}: expected ${types.join(' or ')}, got ${k}`];
    }
    if (schema.const !== undefined && value !== schema.const)
        errs.push(`${path}: must be ${JSON.stringify(schema.const)}`);
    if (schema.enum && !schema.enum.includes(value))
        errs.push(`${path}: must be one of ${schema.enum.join(', ')}`);
    if (typeof value === 'number') {
        if (schema.minimum != null && value < schema.minimum)
            errs.push(`${path}: below ${schema.minimum}`);
        if (schema.maximum != null && value > schema.maximum)
            errs.push(`${path}: above ${schema.maximum}`);
    }
    if (typeof value === 'string') {
        if (schema.minLength != null && value.length < schema.minLength)
            errs.push(`${path}: shorter than ${schema.minLength}`);
        if (schema.pattern && !new RegExp(schema.pattern).test(value))
            errs.push(`${path}: doesn't match ${schema.pattern}`);
    }
    if (Array.isArray(value) && schema.items)
        value.forEach((v, i) => errs.push(...validate(v, schema.items, root, `${path}[${i}]`)));
    if (value && typeof value === 'object' && !Array.isArray(value)) {
        const o = value;
        for (const r of schema.required ?? [])
            if (!(r in o))
                errs.push(`${path}: missing ${r}`);
        for (const [k, v] of Object.entries(o)) {
            if (schema.properties && schema.properties[k])
                errs.push(...validate(v, schema.properties[k], root, `${path}.${k}`));
            else if (schema.additionalProperties === false)
                errs.push(`${path}: unexpected ${k}`);
        }
    }
    return errs;
}
