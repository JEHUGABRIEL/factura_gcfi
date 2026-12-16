const UPPERCASE = 'ABCDEFGHJKLMNPQRSTUVWXYZ'
const LOWERCASE = 'abcdefghijkmnopqrstuvwxyz'
const DIGITS = '23456789'
const SYMBOLS = '!@#$%'

function randomIndex(max: number): number {
  return crypto.getRandomValues(new Uint32Array(1))[0] % max
}

function randomChar(chars: string): string {
  return chars[randomIndex(chars.length)]
}

export function generateTemporaryPassword(): string {
  const all = `${UPPERCASE}${LOWERCASE}${DIGITS}${SYMBOLS}`
  const chars = [
    randomChar(UPPERCASE),
    randomChar(LOWERCASE),
    randomChar(DIGITS),
    randomChar(SYMBOLS),
  ]

  while (chars.length < 16) {
    chars.push(randomChar(all))
  }

  for (let index = chars.length - 1; index > 0; index -= 1) {
    const swapIndex = randomIndex(index + 1)
    const current = chars[index]
    chars[index] = chars[swapIndex]
    chars[swapIndex] = current
  }

  return chars.join('')
}
