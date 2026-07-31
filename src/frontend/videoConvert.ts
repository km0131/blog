import { FFmpeg } from '@ffmpeg/ffmpeg'
import { fetchFile, toBlobURL } from '@ffmpeg/util'

// ffmpeg-core(wasm本体)はサイズが大きいため、実際に変換が必要になるまで読み込まない。
let ffmpegPromise: Promise<FFmpeg> | null = null

async function loadFFmpeg(): Promise<FFmpeg> {
  if (!ffmpegPromise) {
    ffmpegPromise = (async () => {
      const coreBaseURL = 'https://cdn.jsdelivr.net/npm/@ffmpeg/core@0.12.10/dist/esm'
      const ffmpeg = new FFmpeg()
      await ffmpeg.load({
        coreURL: await toBlobURL(`${coreBaseURL}/ffmpeg-core.js`, 'text/javascript'),
        wasmURL: await toBlobURL(`${coreBaseURL}/ffmpeg-core.wasm`, 'application/wasm'),
      })
      return ffmpeg
    })()
  }
  return ffmpegPromise
}

export function isMovFile(file: File): boolean {
  const name = (file.name || '').toLowerCase()
  return file.type === 'video/quicktime' || name.endsWith('.mov')
}

export async function convertMovToMp4(file: File, onProgress?: (progress: number) => void): Promise<File> {
  const ffmpeg = await loadFFmpeg()
  const inputName = 'input.mov'
  const outputName = 'output.mp4'
  const onFFmpegProgress = ({ progress }: { progress: number }) => { onProgress?.(progress) }
  ffmpeg.on('progress', onFFmpegProgress)
  try {
    await ffmpeg.writeFile(inputName, await fetchFile(file))
    await ffmpeg.exec(['-i', inputName, '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '23', '-c:a', 'aac', '-movflags', '+faststart', outputName])
    const data = await ffmpeg.readFile(outputName)
    const baseName = (file.name || 'video').replace(/\.[^.]+$/, '')
    return new File([(data as Uint8Array).buffer as ArrayBuffer], `${baseName}.mp4`, { type: 'video/mp4' })
  } finally {
    ffmpeg.off('progress', onFFmpegProgress)
    await ffmpeg.deleteFile(inputName).catch(() => {})
    await ffmpeg.deleteFile(outputName).catch(() => {})
  }
}
