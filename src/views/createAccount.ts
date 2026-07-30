import { layout } from './layout'

export function renderCreateAccountPage(currentUser?: { username: string; role: string } | null) {
  const pageTitle = 'アカウント作成 - ワンちゃんブログ'

  const content = `
    <div class="flex justify-between items-end mb-8 border-b border-orange-100 pb-5">
      <div>
        <h2 class="text-2xl font-bold">アカウント作成</h2>
        <p class="text-xs opacity-60">親アカウントのみ新しいアカウントを作成できます</p>
      </div>
      <a href="/posts" class="btn-soft font-bold">一覧に戻る</a>
    </div>

    <div class="paper-frame p-5 md:p-6 max-w-md mx-auto">
      <form id="accountForm" class="space-y-5">
        <div>
          <label class="block text-sm font-medium mb-1">ユーザー名</label>
          <input name="username" required class="block w-full border border-orange-100 rounded px-3 py-2 bg-orange-50/40 focus:bg-white focus:outline-none focus:ring-2 focus:ring-orange-200" />
        </div>
        <div>
          <label class="block text-sm font-medium mb-1">パスワード</label>
          <input type="password" name="password" required minlength="8" class="block w-full border border-orange-100 rounded px-3 py-2 bg-orange-50/40 focus:bg-white focus:outline-none focus:ring-2 focus:ring-orange-200" />
        </div>
        <div>
          <label class="block text-sm font-medium mb-1">権限</label>
          <select name="role" class="block w-full border border-orange-100 rounded px-3 py-2 bg-white focus:outline-none focus:ring-2 focus:ring-orange-200">
            <option value="member">メンバー(投稿の作成・編集のみ)</option>
            <option value="parent">親アカウント(アカウント作成も可能)</option>
          </select>
        </div>
        <button type="button" id="saveBtn" class="btn-soft px-4 py-2">作成</button>
      </form>
    </div>

    <script type="module">
      document.getElementById('saveBtn').addEventListener('click', async () => {
        const form = document.getElementById('accountForm')
        const username = form.querySelector('input[name="username"]').value
        const password = form.querySelector('input[name="password"]').value
        const role = form.querySelector('select[name="role"]').value

        const res = await fetch('/api/account', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ username, password, role })
        })
        const data = await res.json().catch(() => ({}))

        if (res.ok && data.ok) {
          alert('アカウントを作成しました: ' + username)
          form.reset()
        } else {
          alert('作成に失敗しました: ' + (data.error || res.status))
        }
      })
    </script>
  `

  return layout(pageTitle, content, currentUser)
}
