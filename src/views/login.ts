import { layout } from './layout'
import { escapeHtml } from '../lib/html'

export function renderLoginPage({ error = false, next = '' }: { error?: boolean; next?: string } = {}) {
  const pageTitle = 'ログイン - ワンちゃんブログ'
  const nextValue = escapeHtml(next)

  const content = `
    <div class="flex justify-between items-end mb-8 border-b border-orange-100 pb-5">
      <div>
        <h2 class="text-2xl font-bold">ログイン</h2>
        <p class="text-xs opacity-60">投稿の作成・編集にはログインが必要です</p>
      </div>
      <a href="/" class="btn-soft font-bold">ホームに戻る</a>
    </div>

    <div class="paper-frame p-5 md:p-6 max-w-md mx-auto">
      ${error ? `<p class="text-sm text-red-500 mb-4">ユーザー名またはパスワードが違います</p>` : ''}
      <form method="POST" action="/login" class="space-y-5">
        <input type="hidden" name="next" value="${nextValue}" />
        <div>
          <label class="block text-sm font-medium mb-1">ユーザー名</label>
          <input name="username" required autofocus class="block w-full border border-orange-100 rounded px-3 py-2 bg-orange-50/40 focus:bg-white focus:outline-none focus:ring-2 focus:ring-orange-200" />
        </div>
        <div>
          <label class="block text-sm font-medium mb-1">パスワード</label>
          <input type="password" name="password" required class="block w-full border border-orange-100 rounded px-3 py-2 bg-orange-50/40 focus:bg-white focus:outline-none focus:ring-2 focus:ring-orange-200" />
        </div>
        <button type="submit" class="btn-soft px-4 py-2">ログイン</button>
      </form>
    </div>
  `

  return layout(pageTitle, content)
}
