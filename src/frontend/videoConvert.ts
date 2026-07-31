import { FFmpeg } from '@ffmpeg/ffmpeg'
import { fetchFile, toBlobURL } from '@ffmpeg/util'

// mov->mp4変換とサムネイル抽出を同じffmpegワーカーで連続実行するとタブがクラッシュすることが
// あったため、インスタンスは使い捨てにする(処理ごとにload/terminate)。coreのjs/wasmはHTTPキャッシュに
// 乗るため、再ロードのコストは軽い。
async function withFFmpeg<T>(fn: (ffmpeg: FFmpeg) => Promise<T>): Promise<T> {
  const coreBaseURL = 'https://cdn.jsdelivr.net/npm/@ffmpeg/core@0.12.10/dist/esm'
  const ffmpeg = new FFmpeg()
  await ffmpeg.load({
    coreURL: await toBlobURL(`${coreBaseURL}/ffmpeg-core.js`, 'text/javascript'),
    wasmURL: await toBlobURL(`${coreBaseURL}/ffmpeg-core.wasm`, 'application/wasm'),
  })
  try {
    return await fn(ffmpeg)
  } finally {
    ffmpeg.terminate()
  }
}

export function isMovFile(file: File): boolean {
  const name = (file.name || '').toLowerCase()
  return file.type === 'video/quicktime' || name.endsWith('.mov')
}

export function isVideoFile(file: File): boolean {
  return file.type.startsWith('video/') || isMovFile(file)
}

// 一覧のカバー画像用に動画の先頭フレームを静止画として切り出す。
// (`-ss`での途中シークは短い動画で不安定だったため、常に先頭フレームを使う)
export async function extractThumbnail(file: File): Promise<File> {
  return withFFmpeg(async (ffmpeg) => {
    const ext = (file.name.match(/\.[^.]+$/)?.[0] || '.mp4').toLowerCase()
    const inputName = 'thumb-input' + ext
    const outputName = 'thumb-output.png'
    try {
      await ffmpeg.writeFile(inputName, await fetchFile(file))
      const ret = await ffmpeg.exec(['-i', inputName, '-frames:v', '1', outputName])
      if (ret !== 0) throw new Error('failed to extract video thumbnail')
      const data = await ffmpeg.readFile(outputName)
      const baseName = (file.name || 'video').replace(/\.[^.]+$/, '')
      return new File([(data as Uint8Array).buffer as ArrayBuffer], `${baseName}-thumb.png`, { type: 'image/png' })
    } finally {
      await ffmpeg.deleteFile(inputName).catch(() => {})
      await ffmpeg.deleteFile(outputName).catch(() => {})
    }
  })
}

export async function convertMovToMp4(file: File, onProgress?: (progress: number) => void): Promise<File> {
  return withFFmpeg(async (ffmpeg) => {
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
  })
}
