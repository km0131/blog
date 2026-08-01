import { layout } from './layout';
import { marked } from 'marked';
import { sanitizePostHtml } from '../lib/sanitize';
import { escapeHtml, convertVideoTags } from '../lib/html';

export async function renderPostEditor(post: any = null, currentUser?: { username: string; role: string } | null) {
  const isEdit = Boolean(post && post.id)
  // 1. サーバー側で必要な変数の準備
  const title = post ? escapeHtml(post.title) : '';
  const idInput = isEdit ? `<input type="hidden" name="id" value="${post.id}" />` : '';
  
  // サーバー側で初期プレビューHTMLを生成（初回表示用）
  const initialPreviewHtml = post ? sanitizePostHtml(convertVideoTags(await marked(post.body_markdown))) : '';
  const heading = isEdit ? '投稿編集' : '投稿作成'
  const saveLabel = isEdit ? '更新して保存' : '保存'
  const pageTitle = isEdit ? '投稿編集 - ワンちゃんブログ' : '投稿作成 - ワンちゃんブログ'

  // 2. HTMLコンテンツの組み立て
  const content = `
    <div class="flex justify-between items-end mb-8 border-b border-orange-100 pb-5">
      <div>
        <h2 class="text-2xl font-bold">${heading}</h2>
        <p class="text-xs opacity-60">わんことの日常をやわらかく残す</p>
      </div>
      <a href="/posts" class="btn-soft font-bold">一覧に戻る</a>
    </div>
    <div class="flex flex-col md:flex-row gap-8">
      <div class="md:w-1/2 paper-frame p-5 md:p-6">
        <form id="postForm" class="space-y-5">
          ${idInput}
          <div>
            <label class="block text-sm font-medium mb-1">タイトル</label>
            <input name="title" class="block w-full border border-orange-100 rounded px-3 py-2 bg-orange-50/40 focus:bg-white focus:outline-none focus:ring-2 focus:ring-orange-200" value="${title}" />
          </div>
          <div>
            <label class="block text-sm font-medium mb-2">本文（TipTap エディタ）</label>
            <div class="mt-2 flex items-center gap-2">
              <input type="file" id="imageInput" accept="image/png,image/jpeg,image/webp,image/gif" class="hidden" />
              <button type="button" id="insertImageBtn" class="btn-soft my-2 px-3 py-1.5 text-sm">画像を挿入</button>
              <input type="file" id="videoInput" accept="video/mp4,video/webm,video/quicktime,.mov" class="hidden" />
              <button type="button" id="insertVideoBtn" class="btn-soft my-2 px-3 py-1.5 text-sm">動画を挿入</button>
            </div>
            <div id="editor-root" class="mt-3 border border-orange-100 rounded p-3 min-h-80 bg-white prose prose-sm max-w-none"></div>
            <textarea name="body_markdown" class="hidden"></textarea>
          </div>
          <div class="flex items-center space-x-2">
            <button type="button" id="saveBtn" class="btn-soft px-4 py-2">${saveLabel}</button>
          </div>
        </form>
      </div>
      <div class="md:w-1/2 paper-frame p-5 md:p-6">
        <label class="block text-sm font-medium mb-2">プレビュー（Markdown変換結果）</label>
        <div id="preview-pane" class="border border-orange-100 rounded p-3 min-h-80 bg-white prose prose-sm max-w-none">${initialPreviewHtml}</div>
      </div>
    </div>

    <link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/highlight.js/11.8.0/styles/atom-one-dark.min.css" />
    <style>
      #editor-root h1, #preview-pane h1 { font-size: 1.875rem; line-height: 2.25rem; font-weight: 700; margin: 0.8em 0 0.4em; }
      #editor-root h2, #preview-pane h2 { font-size: 1.5rem; line-height: 2rem; font-weight: 700; margin: 0.7em 0 0.35em; }
      #preview-pane video { max-width: 100%; border-radius: 8px; }
    </style>

    <script type="module">
      import { initEditor, getMarkdown, setMarkdown } from "/editor.js";
      import { marked } from "https://cdn.jsdelivr.net/npm/marked/lib/marked.esm.js";

      const editor = initEditor("editor-root");
      const previewPane = document.getElementById("preview-pane");

      // 既存投稿のカバー画像URL(動画サムネイル等)。今回のセッションで動画を
      // 再アップロードしなければ、保存時にこれを使い回してカバー画像が消えないようにする。
      const existingCoverImageUrl = ${JSON.stringify(post?.cover_image_url || null)};

      function updatePreview() {
        if (typeof getMarkdown === "function") {
          const md = getMarkdown();
          previewPane.innerHTML = makeImagesClickable(convertVideoTags(marked.parse(md)));
        }
      }

      const VIDEO_MIME_BY_EXT = { '.mp4': 'video/mp4', '.webm': 'video/webm', '.mov': 'video/quicktime' };

      function isVideoUrl(url) {
        const clean = String(url || '').split(/[?#]/)[0].toLowerCase();
        return Object.keys(VIDEO_MIME_BY_EXT).some((ext) => clean.endsWith(ext));
      }

      function getFirstImageUrl(md) {
        for (const m of md.matchAll(/!\\[.*?\\]\\((.*?)\\)/g)) {
          if (!isVideoUrl(m[1])) return m[1];
        }
        return null;
      }

      // アップロードした動画URL -> 自動生成したサムネイル画像URL
      const videoThumbnails = {};

      // 本文に画像が無く動画だけの場合、一覧のカバー画像に動画サムネイルを使う
      function getFirstVideoThumbnailUrl(md) {
        for (const m of md.matchAll(/!\\[.*?\\]\\((.*?)\\)/g)) {
          if (isVideoUrl(m[1]) && videoThumbnails[m[1]]) return videoThumbnails[m[1]];
        }
        return null;
      }

      // Same-syntax trick as photos (![label](url)): marked always renders
      // image syntax as <img>, so uploaded videos need this same conversion
      // the server applies (see convertVideoTags in src/lib/html.ts).
      function convertVideoTags(html) {
        return String(html).replace(/<img\\s+([^>]*?)src="([^"]+)"([^>]*)>/g, (match, before, src) => {
          const clean = src.split(/[?#]/)[0].toLowerCase();
          const ext = Object.keys(VIDEO_MIME_BY_EXT).find((e) => clean.endsWith(e));
          if (!ext) return match;
          return '<video controls preload="metadata" class="post-video"><source src="' + src + '" type="' + VIDEO_MIME_BY_EXT[ext] + '"></video>';
        });
      }

      // Wrap images with anchors and set display width (client-side DOM safer)
      function makeImagesClickable(html) {
        try {
          const container = document.createElement('div')
          container.innerHTML = String(html)
          const imgs = container.querySelectorAll('img')
          imgs.forEach((img) => {
            // set fixed width and maintain aspect ratio
            img.setAttribute('width', '300')
            img.style.height = 'auto'
            // wrap with anchor
            const src = img.getAttribute('src')
            if (src && img.parentElement?.tagName !== 'A') {
              const a = document.createElement('a')
              a.href = src
              a.target = '_blank'
              a.rel = 'noopener noreferrer'
              img.parentNode?.replaceChild(a, img)
              a.appendChild(img)
            }
          })
          return container.innerHTML
        } catch (e) {
          // fallback to simple regex replace
          return String(html).replace(/<img\\s+([^>]*?)src="([^"]+)"([^>]*)>/g, '<a href="$2" target="_blank" rel="noopener noreferrer"><img $1src="$2"$3 width="300"></a>')
        }
      }

      // If server provided initial preview HTML, post-process image links
      if (previewPane && previewPane.innerHTML) {
        previewPane.innerHTML = makeImagesClickable(previewPane.innerHTML);
      }

      if (editor) {
        editor.on("update", updatePreview);
      }

      // 編集時の初期値セット（生のMarkdownをエディタにセット）
      // updatePreview/convertVideoTags等が使う const 群より後でないと呼び出し時に
      // ReferenceError (TDZ) になるため、この位置で実行する。
      ${post ? `
        const initialMarkdown = ${JSON.stringify(post.body_markdown).replace(/</g, '\\u003c')};
        if (typeof setMarkdown === 'function') {
          setMarkdown(initialMarkdown);
        } else if (editor && initialMarkdown) {
          // フォールバック: そのままテキストとして挿入
          editor.chain().focus().setContent(initialMarkdown).run();
        }
        // 初期プレビューを更新
        updatePreview();
      ` : ''}

      // iPhone(mov)動画をアップロード前にブラウザ上でmp4へ変換する(ffmpeg.wasm、/videoConvert.js内で使う瞬間まで遅延ロード)
      const videoConvertModule = import("/videoConvert.js");

      // アップロード処理: 画像・動画共通の関数 + input change で自動実行
      async function uploadAndInsert(file, button, inputEl) {
        if (!editor) return;
        if (!file) { alert("ファイルを選択してください"); return; }

        const oldLabel = button?.textContent || '';
        let uploadFile = file;

        const { isMovFile, isVideoFile, convertMovToMp4, extractThumbnail } = await videoConvertModule;
        if (isMovFile(file)) {
          if (button) { button.textContent = "動画を変換中..."; button.disabled = true; }
          try {
            uploadFile = await convertMovToMp4(file, (progress) => {
              if (button) button.textContent = '変換中... ' + Math.round(Math.max(0, Math.min(1, progress)) * 100) + '%';
            });
          } catch (e) {
            alert("動画の変換に失敗しました: " + e.message);
            if (button) { button.textContent = oldLabel; button.disabled = false; }
            return;
          }
        }

        const fd = new FormData();
        fd.append("file", uploadFile);
        if (button) { button.textContent = "アップロード中..."; button.disabled = true; }

        try {
          const res = await fetch("/api/uploads", { method: "POST", body: fd });
          const data = await res.json();
          if (!res.ok || !data.ok || !data.url) {
            throw new Error(data.error || "unknown error");
          }
          try {
            const existingMd = (typeof getMarkdown === 'function') ? getMarkdown() : (document.querySelector('textarea[name="body_markdown"]')?.value || '')
            const base = uploadFile.name || 'upload'
            const token = '![' + base + ']'
            const count = existingMd.split(token).length - 1
            const label = count > 0 ? base + ' (' + (count + 1) + ')' : base
            editor.chain().focus().insertContent('![' + label + '](' + data.url + ')').run();
          } catch (e) {
            editor.chain().focus().insertContent('![' + uploadFile.name + '](' + data.url + ')').run();
          }
          if (inputEl) inputEl.value = "";
          // update preview immediately
          updatePreview();

          // 動画の場合、一覧のカバー画像用にサムネイルを切り出してアップロードしておく
          // (失敗しても動画自体のアップロードは成功しているので、ここは静かに諦める)
          if (isVideoFile(uploadFile)) {
            if (button) { button.textContent = "サムネイル生成中..."; }
            try {
              const timeout = new Promise((_, reject) => setTimeout(() => reject(new Error("timed out")), 30000));
              const thumbFile = await Promise.race([extractThumbnail(uploadFile), timeout]);
              const thumbFd = new FormData();
              thumbFd.append("file", thumbFile);
              const thumbRes = await fetch("/api/uploads", { method: "POST", body: thumbFd });
              const thumbData = await thumbRes.json();
              if (thumbRes.ok && thumbData.ok && thumbData.url) {
                videoThumbnails[data.url] = thumbData.url;
              }
            } catch (e) {
              console.warn("動画サムネイルの生成に失敗しました:", e);
            }
          }
        } catch (e) {
          alert("アップロードに失敗しました: " + e.message);
        } finally {
          if (button) { button.textContent = oldLabel; button.disabled = false; }
        }
      }

      const insertImageBtn = document.getElementById("insertImageBtn");
      const imageInputEl = document.getElementById("imageInput");
      const insertVideoBtn = document.getElementById("insertVideoBtn");
      const videoInputEl = document.getElementById("videoInput");

      if (insertImageBtn) {
        insertImageBtn.addEventListener("click", () => { imageInputEl?.click(); });
      }
      if (imageInputEl) {
        imageInputEl.addEventListener('change', async (ev) => {
          const file = ev.target.files?.[0];
          await uploadAndInsert(file, insertImageBtn, imageInputEl);
        });
      }

      if (insertVideoBtn) {
        insertVideoBtn.addEventListener("click", () => { videoInputEl?.click(); });
      }
      if (videoInputEl) {
        videoInputEl.addEventListener('change', async (ev) => {
          const file = ev.target.files?.[0];
          await uploadAndInsert(file, insertVideoBtn, videoInputEl);
        });
      }

      // 保存処理
      document.getElementById("saveBtn").addEventListener("click", async () => {
        const form = document.getElementById("postForm");
        const title = form.querySelector('input[name="title"]').value;
        const md = (typeof getMarkdown === "function") ? getMarkdown() : "";
        const id = form.querySelector('input[name="id"]')?.value;
        const coverImageUrl = getFirstImageUrl(md) || getFirstVideoThumbnailUrl(md) || existingCoverImageUrl;

        const obj = { id, title, body_markdown: md, cover_image_url: coverImageUrl };
        const res = await fetch("/api/posts", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(obj)
        });

        if (res.ok) {
          location.href = "/posts";
        } else {
          alert("保存に失敗しました");
        }
      });
    </script>
  `;

  return layout(pageTitle, content, currentUser);
}
