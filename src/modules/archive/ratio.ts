export function manualRatioMultiplier(original: string | null, response: string | null) {
  if (original === null || response === null || original === "0") return null;
  const reference = BigInt(original);
  const compared = BigInt(response);
  const hundred = BigInt(100);
  const hundredths = (compared * hundred + reference / BigInt(2)) / reference;
  if (compared > BigInt(0) && hundredths === BigInt(0)) return "<0.01×";
  const integer = (hundredths / hundred).toLocaleString("en-US");
  const decimals = (hundredths % hundred).toString().padStart(2, "0").replace(/0+$/, "");
  return (decimals ? integer + "." + decimals : integer) + "×";
}
