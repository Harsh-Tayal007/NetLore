export function isGeneratedHandle(handle: string) {
  return /^user_[a-f0-9]{24}$/i.test(handle);
}
