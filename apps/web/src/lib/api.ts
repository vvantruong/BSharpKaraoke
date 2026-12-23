export const api = async <T>(url: string, init?: RequestInit): Promise<T> => {
  const response = await fetch(url, {
    credentials: 'include',
    ...init,
    headers: init?.body && !(init.body instanceof FormData) ? { 'Content-Type': 'application/json', ...init.headers } : init?.headers,
  })
  const data = await response.json().catch(() => ({})) as { error?: string; message?: string }
  if (!response.ok) throw new Error(data.error || data.message || (response.status >= 500 ? 'The studio server is not responding' : 'Request failed'))
  return data as T
}

/* fetch cannot report upload progress. */
export const upload = <T>(url: string, body: FormData, onProgress: (ratio: number) => void) => new Promise<T>((resolve, reject) => {
  const request = new XMLHttpRequest()
  request.open('POST', url)
  request.withCredentials = true
  request.upload.onprogress = (event) => { if (event.lengthComputable) onProgress(event.loaded / event.total) }
  request.onerror = () => reject(new Error('The upload was interrupted. Check your connection and try again.'))
  request.onload = () => {
    let data: { error?: string; message?: string } = {}
    try { data = JSON.parse(request.responseText) } catch { /* Handled by status. */ }
    if (request.status >= 200 && request.status < 300) resolve(data as T)
    else reject(new Error(data.error || data.message || 'Upload failed'))
  }
  request.send(body)
})

export const clock = (seconds: number, tenths = false) => {
  const safe = Math.max(0, seconds || 0)
  const base = `${Math.floor(safe / 60)}:${String(Math.floor(safe % 60)).padStart(2, '0')}`
  return tenths ? `${base}.${Math.floor((safe * 10) % 10)}` : base
}
