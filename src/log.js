// What may be said about an error in the server log: its kind and where it happened. Never its
// message, because that can quote a customer's words or number, or the address of a private webhook.
export function describeError(err) {
  const name = err?.constructor?.name || "Error";
  const code = err?.cause?.code || err?.code || err?.status;
  return code ? `${name} (${code})` : name;
}

export function errorTrail(err) {
  const frames = String(err?.stack || "").split("\n").filter((line) => /^\s+at /.test(line));
  return [describeError(err), ...frames].join("\n");
}
