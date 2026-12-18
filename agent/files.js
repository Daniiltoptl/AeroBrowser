// No paths, arbitrary MIME types or executable file handling on the host.
function validateFiles(files = []) {
  if (!Array.isArray(files) || files.length > 3) return null
  let chars = 0,
    bytes = 0
  const out = []
  for (const file of files) {
    const { name, type, data } = file || {}
    if (
      typeof name !== 'string' ||
      !name ||
      name.length > 124 ||
      /[\\/\x00-\x1f\u202a-\u202e]/.test(name) ||
      typeof data !== 'string' ||
      !data.length
    )
      return null
    if (type === 'text/plain') {
      chars += data.length
      if (chars > 12000 || data.includes('\0')) return null
    } else {
      const image = type === 'image/jpeg' && /\.jpg$/i.test(name)
      if (!image && !(type === 'application/pdf' && /\.pdf$/i.test(name)))
        return null
      if (data.length > 5592408) return null
      const buf = Buffer.from(data, 'base64')
      bytes += buf.length
      if (bytes > 4194304 || buf.toString('base64') !== data) return null
      if (
        image
          ? buf.subarray(0, 3).toString('hex') !== 'ffd8ff'
          : buf.subarray(0, 5).toString() !== '%PDF-'
      )
        return null
    }
    out.push({ name, type, data })
  }
  return out
}
module.exports = { validateFiles }
