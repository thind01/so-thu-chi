'use strict';

const DB_NAME = 'SoThuChiLocalDB';
const DB_VERSION = 1;
const STORES = ['accounts', 'categories', 'transactions', 'budgets', 'savingsGoals', 'assets', 'debts'];
const DEFAULT_CATEGORIES = [
  { name: 'Lương', type: 'income', icon: '💼' },
  { name: 'Thưởng', type: 'income', icon: '🎁' },
  { name: 'Thu nhập khác', type: 'income', icon: '＋' },
  { name: 'Ăn uống', type: 'expense', icon: '🍜' },
  { name: 'Đi lại', type: 'expense', icon: '🛵' },
  { name: 'Mua sắm', type: 'expense', icon: '🛍️' },
  { name: 'Tiền nhà', type: 'expense', icon: '🏠' },
  { name: 'Điện nước', type: 'expense', icon: '💡' },
  { name: 'Internet & điện thoại', type: 'expense', icon: '📱' },
  { name: 'Giải trí', type: 'expense', icon: '🎬' },
  { name: 'Y tế', type: 'expense', icon: '🩺' },
  { name: 'Du lịch', type: 'expense', icon: '🧳' },
  { name: 'Khác', type: 'expense', icon: '⋯' }
];

let dbPromise;
let currentView = 'dashboard';
let selectedMonth = monthKey(new Date());
let toastTimer;

function openDB() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      for (const storeName of STORES) {
        if (!db.objectStoreNames.contains(storeName)) db.createObjectStore(storeName, { keyPath: 'id' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('Không thể mở cơ sở dữ liệu trên thiết bị.'));
  });
  return dbPromise;
}

async function dbGetAll(storeName) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readonly');
    const request = tx.objectStore(storeName).getAll();
    request.onsuccess = () => resolve(request.result || []);
    request.onerror = () => reject(request.error);
  });
}

async function dbPut(storeName, value) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    tx.objectStore(storeName).put(value);
    tx.oncomplete = () => resolve(value);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error('Không thể lưu dữ liệu.'));
  });
}

async function dbDelete(storeName, id) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    tx.objectStore(storeName).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

async function dbClear(storeName) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    tx.objectStore(storeName).clear();
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

function uid() {
  if (window.crypto && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  return `id-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function todayISO() {
  const now = new Date();
  const local = new Date(now.getTime() - now.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 10);
}

function monthKey(date) {
  const d = date instanceof Date ? date : new Date(date);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

function formatMoney(value) {
  return new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 0 }).format(Math.round(Number(value) || 0)) + ' ₫';
}

function parseAmount(value) {
  const amount = Number(String(value).replace(/[.,\s]/g, ''));
  return Number.isFinite(amount) ? Math.round(amount) : 0;
}

function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
}

function showToast(message) {
  const toast = document.getElementById('toast');
  toast.textContent = message;
  toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove('show'), 2500);
}

function showModal(html) {
  const dialog = document.getElementById('app-modal');
  document.getElementById('modal-content').innerHTML = html;
  if (!dialog.open) dialog.showModal();
  const close = document.getElementById('modal-close');
  if (close) close.addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', (event) => {
    if (event.target === dialog) dialog.close();
  }, { once: true });
}

function modalShell(title, content) {
  return `<div class="modal-inner"><div class="modal-head"><h2>${title}</h2><button type="button" id="modal-close" class="close-btn" aria-label="Đóng">×</button></div>${content}</div>`;
}

async function seedDefaults() {
  const categories = await dbGetAll('categories');
  if (!categories.length) {
    for (const item of DEFAULT_CATEGORIES) await dbPut('categories', { id: uid(), ...item, active: true });
  }
  const accounts = await dbGetAll('accounts');
  if (!accounts.length) {
    await dbPut('accounts', { id: uid(), name: 'Tiền mặt', type: 'cash', openingBalance: 0, active: true, createdAt: todayISO() });
    await dbPut('accounts', { id: uid(), name: 'Tài khoản ngân hàng', type: 'bank', openingBalance: 0, active: true, createdAt: todayISO() });
  }
}

async function getData() {
  const values = await Promise.all(STORES.map((name) => dbGetAll(name)));
  return Object.fromEntries(STORES.map((name, index) => [name, values[index]]));
}

function transactionAccountDelta(tx, accountId) {
  const amount = Number(tx.amount) || 0;
  switch (tx.type) {
    case 'income': return tx.accountId === accountId ? amount : 0;
    case 'expense': return tx.accountId === accountId ? -amount : 0;
    case 'transfer':
      return (tx.fromAccountId === accountId ? -amount : 0) + (tx.toAccountId === accountId ? amount : 0);
    case 'debt_borrow': return tx.accountId === accountId ? amount : 0;
    case 'debt_lend': return tx.accountId === accountId ? -amount : 0;
    case 'debt_repay': return tx.accountId === accountId ? -amount : 0;
    case 'debt_collect': return tx.accountId === accountId ? amount : 0;
    default: return 0;
  }
}

function accountBalance(account, transactions) {
  return Number(account.openingBalance || 0) + transactions.reduce((sum, tx) => sum + transactionAccountDelta(tx, account.id), 0);
}

function txTypeLabel(type) {
  return ({ income: 'Thu nhập', expense: 'Chi tiêu', transfer: 'Chuyển khoản', debt_borrow: 'Vay tiền', debt_lend: 'Cho vay', debt_repay: 'Trả nợ', debt_collect: 'Thu hồi nợ' })[type] || type;
}

function txPill(type) {
  if (type === 'income') return 'income';
  if (type === 'expense') return 'expense';
  if (type === 'transfer') return 'transfer';
  return 'debt';
}

function categoryName(id, categories) {
  return categories.find((item) => item.id === id)?.name || 'Không phân loại';
}

function accountName(id, accounts) {
  return accounts.find((item) => item.id === id)?.name || 'Tài khoản đã ẩn';
}

function monthTransactions(transactions, month) {
  return transactions.filter((tx) => String(tx.date || '').slice(0, 7) === month);
}

function sumsForMonth(transactions, month) {
  const items = monthTransactions(transactions, month);
  return {
    income: items.filter((tx) => tx.type === 'income').reduce((sum, tx) => sum + Number(tx.amount || 0), 0),
    expense: items.filter((tx) => tx.type === 'expense').reduce((sum, tx) => sum + Number(tx.amount || 0), 0)
  };
}

function debtOutstanding(debt, transactions) {
  const reductions = transactions
    .filter((tx) => tx.debtId === debt.id && (tx.type === 'debt_repay' || tx.type === 'debt_collect'))
    .reduce((sum, tx) => sum + Number(tx.amount || 0), 0);
  return Math.max(0, Number(debt.initialAmount || 0) - reductions);
}

function monthLabel(month) {
  const [year, mon] = month.split('-');
  return `Tháng ${Number(mon)}/${year}`;
}

function renderPageHeading(title, subtitle, right = '') {
  return `<div class="page-heading"><div><h1>${title}</h1><p>${subtitle}</p></div>${right}</div>`;
}

function renderMonthInput() {
  return `<label class="month-control"><span>▦</span><input type="month" id="month-picker" value="${esc(selectedMonth)}" aria-label="Chọn tháng"></label>`;
}

function bindMonthPicker() {
  const picker = document.getElementById('month-picker');
  if (picker) picker.addEventListener('change', async () => {
    if (picker.value) selectedMonth = picker.value;
    await render();
  });
}

function renderEmpty(icon, title, detail) {
  return `<div class="empty-state"><div class="empty-icon">${icon}</div><strong>${title}</strong><div>${detail}</div></div>`;
}

function renderAccountRows(accounts, transactions, activeOnly = true) {
  const list = activeOnly ? accounts.filter((item) => item.active !== false) : accounts;
  if (!list.length) return renderEmpty('▣', 'Chưa có tài khoản', 'Thêm tài khoản để bắt đầu quản lý số dư.');
  return list.map((account) => {
    const icon = account.type === 'cash' ? '💵' : account.type === 'savings' ? '🐷' : '🏦';
    return `<div class="account-row"><div class="account-icon">${icon}</div><div class="account-main"><div class="account-name">${esc(account.name)}</div><div class="account-meta">${account.type === 'cash' ? 'Tiền mặt' : account.type === 'savings' ? 'Tiết kiệm' : 'Ngân hàng'}</div></div><div class="account-value">${formatMoney(accountBalance(account, transactions))}</div></div>`;
  }).join('');
}

function renderRecentTransactions(transactions, categories, accounts, limit = 5) {
  const recent = [...transactions].sort((a, b) => `${b.date}${b.createdAt || ''}`.localeCompare(`${a.date}${a.createdAt || ''}`)).slice(0, limit);
  if (!recent.length) return renderEmpty('⇄', 'Chưa có giao dịch', 'Nhấn nút + bên dưới để nhập khoản thu hoặc chi đầu tiên.');
  return recent.map((tx) => {
    const isIn = ['income', 'debt_borrow', 'debt_collect'].includes(tx.type);
    const sign = isIn ? '+' : ['expense', 'debt_lend', 'debt_repay'].includes(tx.type) ? '−' : '↔';
    const valueClass = isIn ? 'positive' : sign === '−' ? 'negative' : '';
    const name = tx.type === 'transfer' ? `${accountName(tx.fromAccountId, accounts)} → ${accountName(tx.toAccountId, accounts)}` : (tx.categoryId ? categoryName(tx.categoryId, categories) : txTypeLabel(tx.type));
    return `<div class="list-row"><div class="category-icon">${tx.type === 'income' ? '↗' : tx.type === 'expense' ? '↙' : tx.type === 'transfer' ? '⇄' : '↔'}</div><div class="list-main"><div class="list-name">${esc(name)}</div><div class="list-meta">${esc(tx.date)} · ${esc(tx.note || txTypeLabel(tx.type))}</div></div><div class="list-value ${valueClass}">${sign === '↔' ? '' : sign}${formatMoney(tx.amount)}</div></div>`;
  }).join('');
}

async function renderDashboard(data) {
  const { accounts, transactions, categories, budgets } = data;
  const sums = sumsForMonth(transactions, selectedMonth);
  const totalBalance = accounts.filter((a) => a.active !== false).reduce((sum, a) => sum + accountBalance(a, transactions), 0);
  const monthlyBudgets = budgets.filter((b) => b.month === selectedMonth);
  const expenses = monthTransactions(transactions, selectedMonth).filter((tx) => tx.type === 'expense');
  const categoryTotals = categories.filter((c) => c.type === 'expense').map((cat) => ({ name: cat.name, amount: expenses.filter((tx) => tx.categoryId === cat.id).reduce((sum, tx) => sum + Number(tx.amount || 0), 0) })).filter((x) => x.amount > 0).sort((a, b) => b.amount - a.amount).slice(0, 5);
  const maxCategory = Math.max(1, ...categoryTotals.map((x) => x.amount));
  const budgetTotal = monthlyBudgets.reduce((sum, b) => sum + Number(b.amount || 0), 0);
  const budgetHtml = monthlyBudgets.length ? `<div class="breakdown-top"><span>Đã chi / ngân sách</span><strong>${formatMoney(sums.expense)} / ${formatMoney(budgetTotal)}</strong></div><div class="progress-track"><div class="progress-bar ${sums.expense > budgetTotal ? 'over' : ''}" style="width:${Math.min(100, budgetTotal ? sums.expense / budgetTotal * 100 : 0)}%"></div></div>` : `<div class="info-note">Chưa thiết lập ngân sách cho ${monthLabel(selectedMonth)}. Bạn có thể thêm tại mục Ngân sách.</div>`;
  return `${renderPageHeading('Tổng quan', `Tình hình tài chính · ${monthLabel(selectedMonth)}`, renderMonthInput())}
    <section class="balance-card"><div class="eyebrow">TỔNG SỐ DƯ CÁC TÀI KHOẢN</div><div class="balance-amount">${formatMoney(totalBalance)}</div><div class="balance-foot"><div>Thu trong tháng<strong>${formatMoney(sums.income)}</strong></div><div>Chi trong tháng<strong>${formatMoney(sums.expense)}</strong></div><div>Chênh lệch<strong>${formatMoney(sums.income - sums.expense)}</strong></div></div></section>
    <div class="stat-grid"><div class="stat-card"><div class="stat-label">↗ Tổng thu</div><div class="stat-value positive">${formatMoney(sums.income)}</div></div><div class="stat-card"><div class="stat-label">↙ Tổng chi</div><div class="stat-value negative">${formatMoney(sums.expense)}</div></div><div class="stat-card"><div class="stat-label">⇄ Thu − Chi</div><div class="stat-value">${formatMoney(sums.income - sums.expense)}</div></div><div class="stat-card"><div class="stat-label">▣ Số tài khoản</div><div class="stat-value">${accounts.filter((a) => a.active !== false).length}</div></div></div>
    <section class="section-card"><div class="section-title"><span>Số dư theo tài khoản</span><button class="small-link" data-view="accounts">Quản lý</button></div>${renderAccountRows(accounts, transactions)}</section>
    <section class="section-card"><div class="section-title"><span>Chi tiêu theo danh mục</span><button class="small-link" data-view="reports">Chi tiết</button></div>${categoryTotals.length ? `<div class="category-breakdown">${categoryTotals.map((item) => `<div><div class="breakdown-top"><span>${esc(item.name)}</span><strong>${formatMoney(item.amount)}</strong></div><div class="breakdown-line"><span style="width:${Math.round(item.amount / maxCategory * 100)}%"></span></div></div>`).join('')}</div>` : renderEmpty('◌', 'Chưa có khoản chi', 'Biểu đồ sẽ xuất hiện sau khi bạn nhập giao dịch chi.')}</section>
    <section class="section-card"><div class="section-title"><span>Ngân sách tháng</span><button class="small-link" data-view="budgets">Thiết lập</button></div>${budgetHtml}</section>
    <section class="section-card"><div class="section-title"><span>Giao dịch gần đây</span><button class="small-link" data-view="transactions">Xem tất cả</button></div>${renderRecentTransactions(monthTransactions(transactions, selectedMonth), categories, accounts, 5)}</section>`;
}

async function renderTransactions(data) {
  const { transactions, categories, accounts } = data;
  const items = monthTransactions(transactions, selectedMonth).sort((a, b) => `${b.date}${b.createdAt || ''}`.localeCompare(`${a.date}${a.createdAt || ''}`));
  const sums = sumsForMonth(transactions, selectedMonth);
  const rows = items.length ? items.map((tx) => {
    const incomeLike = ['income', 'debt_borrow', 'debt_collect'].includes(tx.type);
    const isOut = ['expense', 'debt_lend', 'debt_repay'].includes(tx.type);
    const sign = incomeLike ? '+' : isOut ? '−' : '↔';
    const valueClass = incomeLike ? 'positive' : isOut ? 'negative' : '';
    const label = tx.type === 'transfer' ? `${accountName(tx.fromAccountId, accounts)} → ${accountName(tx.toAccountId, accounts)}` : tx.categoryId ? categoryName(tx.categoryId, categories) : txTypeLabel(tx.type);
    const account = tx.type === 'transfer' ? '' : ` · ${accountName(tx.accountId, accounts)}`;
    const deletable = ['income', 'expense', 'transfer'].includes(tx.type);
    return `<div class="list-row"><div class="category-icon">${tx.type === 'income' ? '↗' : tx.type === 'expense' ? '↙' : tx.type === 'transfer' ? '⇄' : '↔'}</div><div class="list-main"><div class="list-name">${esc(label)}</div><div class="list-meta">${esc(tx.date)}${esc(account)} · ${esc(tx.note || txTypeLabel(tx.type))}</div><div style="margin-top:6px"><span class="pill ${txPill(tx.type)}">${txTypeLabel(tx.type)}</span></div></div><div><div class="list-value ${valueClass}">${sign === '↔' ? '' : sign}${formatMoney(tx.amount)}</div>${deletable ? `<button class="small-link" data-edit-tx="${esc(tx.id)}">Sửa</button><button class="small-link" data-delete-tx="${esc(tx.id)}" style="color:var(--red)">Xóa</button>` : ''}</div></div>`;
  }).join('') : renderEmpty('⇄', 'Không có giao dịch trong tháng', 'Bạn có thể thêm giao dịch bằng nút + ở thanh điều hướng.');
  return `${renderPageHeading('Giao dịch', 'Theo dõi tất cả khoản thu, chi và chuyển tiền.', renderMonthInput())}
    <div class="month-total-row"><div class="month-total"><span>Tổng thu</span><strong class="positive">${formatMoney(sums.income)}</strong></div><div class="month-total"><span>Tổng chi</span><strong class="negative">${formatMoney(sums.expense)}</strong></div></div>
    <section class="section-card">${rows}</section>`;
}

async function renderAccounts(data) {
  const { accounts, transactions } = data;
  const total = accounts.filter((a) => a.active !== false).reduce((sum, a) => sum + accountBalance(a, transactions), 0);
  const list = accounts.length ? accounts.map((account) => `<div class="list-row"><div class="account-icon">${account.type === 'cash' ? '💵' : account.type === 'savings' ? '🐷' : '🏦'}</div><div class="list-main"><div class="list-name">${esc(account.name)}</div><div class="list-meta">${account.type === 'cash' ? 'Tiền mặt' : account.type === 'savings' ? 'Tiết kiệm' : 'Ngân hàng'} · Số dư đầu kỳ: ${formatMoney(account.openingBalance)}</div><div class="list-meta">${account.active === false ? 'Đã lưu trữ' : 'Đang hoạt động'}</div></div><div class="list-value">${formatMoney(accountBalance(account, transactions))}<div style="margin-top:5px"><button class="small-link" data-edit-account="${esc(account.id)}">Sửa</button></div></div></div>`).join('') : renderEmpty('▣', 'Chưa có tài khoản', 'Thêm tài khoản đầu tiên.');
  return `${renderPageHeading('Tài khoản', 'Quản lý tiền mặt, ngân hàng và tài khoản tiết kiệm.')}
    <section class="balance-card"><div class="eyebrow">TỔNG SỐ DƯ ĐANG HOẠT ĐỘNG</div><div class="balance-amount">${formatMoney(total)}</div><div class="balance-foot"><div>${accounts.filter((a) => a.active !== false).length} tài khoản đang hoạt động</div></div></section>
    <div class="button-row" style="margin-bottom:13px"><button class="primary-btn" data-action="add-account">＋ Thêm tài khoản</button></div>
    <section class="section-card"><div class="section-title">Danh sách tài khoản</div>${list}</section>
    <div class="info-note">Số dư được tính từ số dư ban đầu cộng các giao dịch phát sinh. Không nhập lại số dư hiện tại làm số dư ban đầu nếu đã có lịch sử giao dịch, vì sẽ bị tính trùng.</div>`;
}

async function renderBudgets(data) {
  const { budgets, categories, transactions } = data;
  const list = budgets.filter((b) => b.month === selectedMonth).map((budget) => {
    const spent = monthTransactions(transactions, selectedMonth).filter((tx) => tx.type === 'expense' && tx.categoryId === budget.categoryId).reduce((sum, tx) => sum + Number(tx.amount || 0), 0);
    const amount = Number(budget.amount || 0);
    const pct = amount > 0 ? spent / amount * 100 : 0;
    return `<div class="list-row"><div class="category-icon">◷</div><div class="list-main"><div class="list-name">${esc(categoryName(budget.categoryId, categories))}</div><div class="list-meta">Đã chi ${formatMoney(spent)} / ${formatMoney(amount)}</div><div class="progress-track"><div class="progress-bar ${pct > 100 ? 'over' : ''}" style="width:${Math.min(100, pct)}%"></div></div></div><div class="list-value">${Math.round(pct)}%<div><button class="small-link" data-delete-budget="${esc(budget.id)}" style="color:var(--red)">Xóa</button></div></div></div>`;
  }).join('');
  const totalBudget = budgets.filter((b) => b.month === selectedMonth).reduce((sum, b) => sum + Number(b.amount || 0), 0);
  const totalSpent = sumsForMonth(transactions, selectedMonth).expense;
  return `${renderPageHeading('Ngân sách', `Giới hạn chi tiêu theo danh mục · ${monthLabel(selectedMonth)}`, renderMonthInput())}
    <div class="month-total-row"><div class="month-total"><span>Tổng ngân sách</span><strong>${formatMoney(totalBudget)}</strong></div><div class="month-total"><span>Tổng đã chi</span><strong class="negative">${formatMoney(totalSpent)}</strong></div></div>
    <button class="primary-btn full" data-action="add-budget" style="margin-bottom:13px">＋ Thiết lập ngân sách</button>
    <section class="section-card">${list || renderEmpty('◷', 'Chưa có ngân sách', 'Thêm ngân sách cho các danh mục chi tiêu cần kiểm soát.')}</section>
    <div class="info-note">Tỷ lệ sử dụng ngân sách = Tổng chi thực tế của danh mục ÷ Ngân sách danh mục × 100%. Giao dịch chuyển tiền và trả nợ không được tính vào chi tiêu ngân sách.</div>`;
}

async function renderReports(data) {
  const { transactions, categories } = data;
  const items = monthTransactions(transactions, selectedMonth);
  const sums = sumsForMonth(transactions, selectedMonth);
  const expenses = items.filter((tx) => tx.type === 'expense');
  const catSums = categories.filter((c) => c.type === 'expense').map((cat) => ({ name: cat.name, total: expenses.filter((tx) => tx.categoryId === cat.id).reduce((sum, tx) => sum + Number(tx.amount || 0), 0) })).filter((x) => x.total > 0).sort((a, b) => b.total - a.total);
  const max = Math.max(1, ...catSums.map((x) => x.total));
  return `${renderPageHeading('Báo cáo', `Phân tích thu chi · ${monthLabel(selectedMonth)}`, renderMonthInput())}
    <div class="stat-grid"><div class="stat-card"><div class="stat-label">Tổng thu</div><div class="stat-value positive">${formatMoney(sums.income)}</div></div><div class="stat-card"><div class="stat-label">Tổng chi</div><div class="stat-value negative">${formatMoney(sums.expense)}</div></div><div class="stat-card"><div class="stat-label">Chênh lệch</div><div class="stat-value">${formatMoney(sums.income - sums.expense)}</div></div><div class="stat-card"><div class="stat-label">Số giao dịch thu/chi</div><div class="stat-value">${items.filter((tx) => ['income', 'expense'].includes(tx.type)).length}</div></div></div>
    <section class="section-card"><div class="section-title">Cơ cấu chi tiêu theo danh mục</div>${catSums.length ? `<div class="category-breakdown">${catSums.map((item) => `<div><div class="breakdown-top"><span>${esc(item.name)}</span><strong>${formatMoney(item.total)} · ${sums.expense ? (item.total / sums.expense * 100).toFixed(1) : 0}%</strong></div><div class="breakdown-line"><span style="width:${item.total / max * 100}%"></span></div></div>`).join('')}</div>` : renderEmpty('◌', 'Chưa có dữ liệu chi tiêu', 'Nhập giao dịch chi để xem báo cáo.')}</section>
    <section class="section-card"><div class="section-title">Tổng kết</div><div class="settings-row"><div><strong>Thu nhập</strong><small>Tổng các giao dịch thu</small></div><strong class="positive">${formatMoney(sums.income)}</strong></div><div class="settings-row"><div><strong>Chi tiêu</strong><small>Tổng các giao dịch chi</small></div><strong class="negative">${formatMoney(sums.expense)}</strong></div><div class="settings-row"><div><strong>Tỷ lệ tiết kiệm trong tháng</strong><small>(Thu − Chi) ÷ Thu × 100%</small></div><strong>${sums.income > 0 ? ((sums.income - sums.expense) / sums.income * 100).toFixed(1) : '—'}${sums.income > 0 ? '%' : ''}</strong></div></section>`;
}

async function renderPlanning(data) {
  const { savingsGoals, assets } = data;
  const goals = savingsGoals.map((goal) => {
    const current = Number(goal.currentAmount || 0);
    const target = Number(goal.targetAmount || 0);
    const pct = target > 0 ? current / target * 100 : 0;
    return `<div class="list-row"><div class="category-icon">🐷</div><div class="list-main"><div class="list-name">${esc(goal.name)}</div><div class="list-meta">${formatMoney(current)} / ${formatMoney(target)}${goal.targetDate ? ` · Mục tiêu ${esc(goal.targetDate)}` : ''}</div><div class="progress-track"><div class="progress-bar" style="width:${Math.min(100, pct)}%"></div></div></div><div class="list-value">${Math.round(pct)}%<div><button class="small-link" data-edit-goal="${esc(goal.id)}">Sửa</button></div></div></div>`;
  }).join('');
  const assetRows = assets.map((asset) => `<div class="list-row"><div class="category-icon">◆</div><div class="list-main"><div class="list-name">${esc(asset.name)}</div><div class="list-meta">${esc(asset.note || 'Tài sản tham khảo')} · ${esc(asset.valuationDate || '')}</div></div><div class="list-value">${formatMoney(asset.value)}<div><button class="small-link" data-delete-asset="${esc(asset.id)}" style="color:var(--red)">Xóa</button></div></div></div>`).join('');
  const totalAssets = assets.reduce((sum, a) => sum + Number(a.value || 0), 0);
  return `${renderPageHeading('Tiết kiệm & tài sản', 'Theo dõi mục tiêu và giá trị tài sản tham khảo.')}
    <div class="stat-card" style="margin-bottom:13px"><div class="stat-label">Tổng giá trị tài sản đã khai báo</div><div class="stat-value">${formatMoney(totalAssets)}</div></div>
    <section class="section-card"><div class="section-title"><span>Mục tiêu tiết kiệm</span><button class="small-link" data-action="add-goal">＋ Thêm</button></div>${goals || renderEmpty('🐷', 'Chưa có mục tiêu tiết kiệm', 'Tạo mục tiêu để theo dõi tiến độ dành dụm.')}</section>
    <section class="section-card"><div class="section-title"><span>Tài sản tham khảo</span><button class="small-link" data-action="add-asset">＋ Thêm</button></div>${assetRows || renderEmpty('◆', 'Chưa khai báo tài sản', 'Có thể thêm xe, thiết bị hoặc tài sản có giá trị khác.')}</section>
    <div class="info-note">Số tiền trong mục tiêu tiết kiệm và giá trị tài sản ở đây chỉ dùng để theo dõi tham khảo, không cộng vào số dư tài khoản và không tự động thay đổi khi bạn chi tiền.</div>`;
}

async function renderDebts(data) {
  const { debts, transactions } = data;
  const payable = debts.filter((d) => d.direction === 'payable');
  const receivable = debts.filter((d) => d.direction === 'receivable');
  const totalPayable = payable.reduce((sum, d) => sum + debtOutstanding(d, transactions), 0);
  const totalReceivable = receivable.reduce((sum, d) => sum + debtOutstanding(d, transactions), 0);
  const renderDebtList = (list) => list.map((debt) => {
    const outstanding = debtOutstanding(debt, transactions);
    return `<div class="list-row"><div class="category-icon">${debt.direction === 'payable' ? '↘' : '↗'}</div><div class="list-main"><div class="list-name">${esc(debt.person)}</div><div class="list-meta">${debt.direction === 'payable' ? 'Bạn cần trả' : 'Cần thu hồi'} · Ban đầu ${formatMoney(debt.initialAmount)}${debt.dueDate ? ` · Hạn ${esc(debt.dueDate)}` : ''}</div><div class="list-meta">Còn lại: <strong>${formatMoney(outstanding)}</strong></div></div><div class="list-value">${outstanding > 0 ? `<button class="small-link" data-debt-action="${esc(debt.id)}">${debt.direction === 'payable' ? 'Trả nợ' : 'Thu hồi'}</button>` : '<span class="pill">Đã tất toán</span>'}</div></div>`;
  }).join('');
  return `${renderPageHeading('Vay & nợ', 'Theo dõi khoản vay và khoản cho người khác vay.')}
    <div class="stat-grid"><div class="stat-card"><div class="stat-label">Bạn đang nợ</div><div class="stat-value negative">${formatMoney(totalPayable)}</div></div><div class="stat-card"><div class="stat-label">Người khác đang nợ bạn</div><div class="stat-value positive">${formatMoney(totalReceivable)}</div></div></div>
    <button class="primary-btn full" data-action="add-debt" style="margin-bottom:13px">＋ Thêm khoản vay / cho vay</button>
    <section class="section-card"><div class="section-title">Khoản bạn cần trả</div>${renderDebtList(payable) || renderEmpty('↘', 'Không có khoản vay', 'Các khoản bạn vay sẽ xuất hiện ở đây.')}</section>
    <section class="section-card"><div class="section-title">Khoản cần thu hồi</div>${renderDebtList(receivable) || renderEmpty('↗', 'Không có khoản cho vay', 'Các khoản bạn cho người khác vay sẽ xuất hiện ở đây.')}</section>
    <div class="info-note">Khi tạo khoản vay, số tiền vay được cộng vào số dư tài khoản nhưng không tính là thu nhập. Khi trả nợ, số dư giảm nhưng không tính là chi phí. Cho vay và thu hồi nợ cũng được xử lý tương tự.</div>`;
}

async function renderMore(data) {
  const debtCount = data.debts.filter((d) => debtOutstanding(d, data.transactions) > 0).length;
  return `${renderPageHeading('Quản lý khác', 'Ngân sách, báo cáo, tiết kiệm và cài đặt dữ liệu.')}
    <div class="more-grid">
      <button class="more-tile" data-view="budgets"><span class="tile-icon">◷</span><strong>Ngân sách</strong><small>Thiết lập giới hạn chi tiêu</small></button>
      <button class="more-tile" data-view="reports"><span class="tile-icon">▥</span><strong>Báo cáo</strong><small>Phân tích thu chi theo tháng</small></button>
      <button class="more-tile" data-view="planning"><span class="tile-icon">🐷</span><strong>Tiết kiệm & tài sản</strong><small>Theo dõi mục tiêu và tài sản</small></button>
      <button class="more-tile" data-view="debts"><span class="tile-icon">⇄</span><strong>Vay & nợ</strong><small>${debtCount} khoản còn số dư</small></button>
      <button class="more-tile" data-view="categories"><span class="tile-icon">▤</span><strong>Danh mục</strong><small>Thêm, đổi tên hoặc ẩn danh mục</small></button>
      <button class="more-tile" data-view="settings"><span class="tile-icon">⚙</span><strong>Sao lưu & cài đặt</strong><small>Xuất và khôi phục dữ liệu</small></button>
    </div>
    <div class="info-note" style="margin-top:14px">Phiên bản thử nghiệm cá nhân. Dữ liệu được lưu trong bộ nhớ của trình duyệt trên thiết bị này; nên tạo bản sao lưu định kỳ.</div>`;
}

async function renderCategories(data) {
  const list = data.categories.map((category) => `<div class="list-row"><div class="category-icon">${esc(category.icon || '•')}</div><div class="list-main"><div class="list-name">${esc(category.name)}</div><div class="list-meta">${category.type === 'income' ? 'Danh mục thu' : 'Danh mục chi'} · ${category.active === false ? 'Đang ẩn' : 'Đang sử dụng'}</div></div><div class="list-value"><button class="small-link" data-edit-category="${esc(category.id)}">Sửa</button><button class="small-link" data-toggle-category="${esc(category.id)}">${category.active === false ? 'Hiện' : 'Ẩn'}</button></div></div>`).join('');
  return `${renderPageHeading('Danh mục', 'Quản lý các nhóm thu nhập và chi tiêu.')}
    <button class="primary-btn full" data-action="add-category" style="margin-bottom:13px">＋ Thêm danh mục</button>
    <section class="section-card">${list || renderEmpty('▤', 'Chưa có danh mục', 'Thêm danh mục thu hoặc chi để phân loại giao dịch.')}</section>
    <div class="info-note">Ẩn danh mục sẽ không xóa các giao dịch cũ đã gắn với danh mục đó. Danh mục đang ẩn sẽ không xuất hiện trong biểu mẫu giao dịch mới.</div>`;
}

async function renderSettings(data) {
  return `${renderPageHeading('Sao lưu & cài đặt', 'Bảo vệ dữ liệu tài chính cá nhân của bạn.')}
    <section class="section-card">
      <div class="settings-row"><div><strong>Xuất bản sao lưu</strong><small>Tải toàn bộ dữ liệu thành một file JSON để lưu ở nơi an toàn.</small></div><button class="secondary-btn" id="export-backup">Xuất file</button></div>
      <div class="settings-row"><div><strong>Khôi phục bản sao lưu</strong><small>Nhập file JSON đã xuất trước đó. Dữ liệu hiện tại sẽ được thay thế.</small></div><button class="secondary-btn" id="import-backup">Nhập file</button></div>
      <div class="settings-row"><div><strong>Thông tin dữ liệu</strong><small>${data.transactions.length} giao dịch · ${data.accounts.length} tài khoản · ${data.budgets.length} ngân sách</small></div><span class="pill">Trên thiết bị</span></div>
    </section>
    <section class="section-card"><div class="section-title">Quy tắc sử dụng</div><div class="info-note">• Không nhập mật khẩu ngân hàng hoặc thông tin đăng nhập vào ứng dụng.<br>• Không có kết nối ngân hàng tự động; giao dịch được nhập thủ công.<br>• Không xóa dữ liệu trình duyệt khi chưa xuất file sao lưu.<br>• Khi đổi điện thoại, cần xuất JSON ở máy cũ rồi nhập vào máy mới.</div><button class="danger-btn full" id="clear-data">Xóa toàn bộ dữ liệu trên thiết bị</button></section>
    <div class="asset-note">Sổ Thu Chi · Lưu trữ cục bộ · Phiên bản 1.0</div>`;
}

async function render() {
  const data = await getData();
  const main = document.getElementById('app-view');
  const renderers = {
    dashboard: renderDashboard,
    transactions: renderTransactions,
    accounts: renderAccounts,
    budgets: renderBudgets,
    reports: renderReports,
    planning: renderPlanning,
    debts: renderDebts,
    categories: renderCategories,
    more: renderMore,
    settings: renderSettings
  };
  main.innerHTML = await (renderers[currentView] || renderDashboard)(data);
  document.querySelectorAll('.nav-item[data-view]').forEach((button) => {
    button.classList.toggle('active', button.dataset.view === currentView || (currentView !== 'dashboard' && currentView !== 'transactions' && currentView !== 'accounts' && currentView !== 'more' && button.dataset.view === 'more'));
  });
  bindMonthPicker();
  bindPageActions();
}

async function navigate(view) {
  currentView = view;
  await render();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function accountOptions(accounts, selected = '') {
  return accounts.filter((a) => a.active !== false).map((a) => `<option value="${esc(a.id)}" ${a.id === selected ? 'selected' : ''}>${esc(a.name)}</option>`).join('');
}

function categoryOptions(categories, type, selected = '') {
  return categories.filter((c) => c.type === type && c.active !== false).map((c) => `<option value="${esc(c.id)}" ${c.id === selected ? 'selected' : ''}>${esc(c.name)}</option>`).join('');
}

async function openTransactionModal(initialType = 'expense', existing = null) {
  const [accounts, categories] = await Promise.all([dbGetAll('accounts'), dbGetAll('categories')]);
  const activeAccounts = accounts.filter((a) => a.active !== false);
  if (!activeAccounts.length) { showToast('Hãy tạo tài khoản trước khi nhập giao dịch.'); return; }
  const html = modalShell(existing ? 'Sửa giao dịch' : 'Thêm giao dịch', `
    <form id="transaction-form">
      <div class="type-switch"><button type="button" data-txtype="income" class="${initialType === 'income' ? 'active' : ''}">Khoản thu</button><button type="button" data-txtype="expense" class="${initialType === 'expense' ? 'active' : ''}">Khoản chi</button><button type="button" data-txtype="transfer" class="${initialType === 'transfer' ? 'active' : ''}">Chuyển tiền</button></div>
      <input type="hidden" name="type" id="tx-type" value="${initialType}">
      <div class="field"><label>Số tiền (VNĐ) *</label><input name="amount" inputmode="numeric" type="number" min="1" step="1" value="${existing ? Number(existing.amount) : ''}" placeholder="Ví dụ: 150000" required></div>
      <div class="form-grid">
        <div class="field"><label>Ngày giao dịch *</label><input name="date" type="date" value="${esc(existing?.date || todayISO())}" required></div>
        <div class="field" id="tx-account-field"><label>Tài khoản *</label><select name="accountId" required>${accountOptions(activeAccounts, existing?.accountId || existing?.fromAccountId || activeAccounts[0]?.id)}</select></div>
        <div class="field" id="tx-category-field"><label>Danh mục *</label><select name="categoryId" required></select></div>
        <div class="field" id="tx-to-field" style="display:none"><label>Chuyển đến tài khoản *</label><select name="toAccountId">${accountOptions(activeAccounts, existing?.toAccountId || activeAccounts[1]?.id || activeAccounts[0].id)}</select></div>
        <div class="field full-width"><label>Ghi chú</label><input name="note" maxlength="160" value="${esc(existing?.note || '')}" placeholder="Nội dung giao dịch"></div>
      </div>
      <div class="form-hint">Khoản chuyển giữa các tài khoản không được tính là thu hoặc chi.</div>
      <div class="form-actions"><button type="button" class="ghost-btn" id="cancel-modal">Hủy</button><button type="submit" class="primary-btn">${existing ? 'Cập nhật giao dịch' : 'Lưu giao dịch'}</button></div>
    </form>`);
  showModal(html);
  const dialog = document.getElementById('app-modal');
  const form = document.getElementById('transaction-form');
  const typeInput = document.getElementById('tx-type');
  const categorySelect = form.elements.categoryId;
  const categoryField = document.getElementById('tx-category-field');
  const toField = document.getElementById('tx-to-field');
  const toSelect = form.elements.toAccountId;
  function setType(type) {
    typeInput.value = type;
    dialog.querySelectorAll('[data-txtype]').forEach((b) => b.classList.toggle('active', b.dataset.txtype === type));
    const isTransfer = type === 'transfer';
    categoryField.style.display = isTransfer ? 'none' : '';
    toField.style.display = isTransfer ? '' : 'none';
    categorySelect.required = !isTransfer;
    toSelect.required = isTransfer;
    categorySelect.innerHTML = categoryOptions(categories, type, existing?.categoryId || '');
  }
  dialog.querySelectorAll('[data-txtype]').forEach((b) => b.addEventListener('click', () => setType(b.dataset.txtype)));
  document.getElementById('cancel-modal').addEventListener('click', () => dialog.close());
  setType(initialType);
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const amount = parseAmount(form.elements.amount.value);
    const type = typeInput.value;
    const accountId = form.elements.accountId.value;
    const date = form.elements.date.value;
    if (amount <= 0 || !date || !accountId) { showToast('Vui lòng nhập số tiền, ngày và tài khoản hợp lệ.'); return; }
    if (type === 'transfer' && (!toSelect.value || toSelect.value === accountId)) { showToast('Tài khoản chuyển đến phải khác tài khoản nguồn.'); return; }
    const tx = { id: existing?.id || uid(), type, amount, date, accountId, note: form.elements.note.value.trim(), createdAt: existing?.createdAt || new Date().toISOString() };
    if (type === 'transfer') {
      tx.fromAccountId = accountId;
      tx.toAccountId = toSelect.value;
      delete tx.accountId;
    } else {
      tx.categoryId = categorySelect.value;
    }
    await dbPut('transactions', tx);
    dialog.close();
    showToast(existing ? 'Đã cập nhật giao dịch.' : 'Đã lưu giao dịch.');
    await render();
  });
}

async function openAccountModal(account = null) {
  const html = modalShell(account ? 'Sửa tài khoản' : 'Thêm tài khoản', `
    <form id="account-form">
      <div class="field"><label>Tên tài khoản *</label><input name="name" maxlength="50" value="${esc(account?.name || '')}" placeholder="Ví dụ: Vietcombank" required></div>
      <div class="form-grid"><div class="field"><label>Loại tài khoản</label><select name="type"><option value="cash" ${account?.type === 'cash' ? 'selected' : ''}>Tiền mặt</option><option value="bank" ${!account || account.type === 'bank' ? 'selected' : ''}>Ngân hàng</option><option value="savings" ${account?.type === 'savings' ? 'selected' : ''}>Tiết kiệm</option></select></div>
      <div class="field"><label>Số dư ban đầu (VNĐ)</label><input name="openingBalance" type="number" step="1" value="${Number(account?.openingBalance || 0)}"></div></div>
      ${account ? `<div class="field"><label>Trạng thái</label><select name="active"><option value="true" ${account.active !== false ? 'selected' : ''}>Đang hoạt động</option><option value="false" ${account.active === false ? 'selected' : ''}>Lưu trữ</option></select></div>` : ''}
      <div class="info-note">Số dư ban đầu là số tiền có trong tài khoản tại thời điểm bắt đầu sử dụng ứng dụng. Các giao dịch sau đó sẽ tự động cộng/trừ vào số dư.</div>
      <div class="form-actions"><button type="button" class="ghost-btn" id="cancel-modal">Hủy</button><button type="submit" class="primary-btn">Lưu tài khoản</button></div>
    </form>`);
  showModal(html);
  const dialog = document.getElementById('app-modal');
  document.getElementById('cancel-modal').addEventListener('click', () => dialog.close());
  document.getElementById('account-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const value = {
      id: account?.id || uid(), name: form.elements.name.value.trim(), type: form.elements.type.value,
      openingBalance: Number(form.elements.openingBalance.value || 0), active: account ? form.elements.active.value === 'true' : true,
      createdAt: account?.createdAt || todayISO()
    };
    if (!value.name || !Number.isFinite(value.openingBalance)) { showToast('Thông tin tài khoản chưa hợp lệ.'); return; }
    await dbPut('accounts', value);
    dialog.close(); showToast('Đã lưu tài khoản.'); await render();
  });
}

async function openBudgetModal() {
  const [categories, budgets] = await Promise.all([dbGetAll('categories'), dbGetAll('budgets')]);
  const expenseCategories = categories.filter((c) => c.type === 'expense' && c.active !== false);
  if (!expenseCategories.length) { showToast('Chưa có danh mục chi tiêu.'); return; }
  const html = modalShell('Thiết lập ngân sách', `
    <form id="budget-form">
      <div class="field"><label>Tháng *</label><input name="month" type="month" value="${esc(selectedMonth)}" required></div>
      <div class="field"><label>Danh mục chi *</label><select name="categoryId">${categoryOptions(categories, 'expense')}</select></div>
      <div class="field"><label>Ngân sách (VNĐ) *</label><input name="amount" type="number" inputmode="numeric" min="1" step="1" placeholder="Ví dụ: 3000000" required></div>
      <div class="form-actions"><button type="button" class="ghost-btn" id="cancel-modal">Hủy</button><button type="submit" class="primary-btn">Lưu ngân sách</button></div>
    </form>`);
  showModal(html);
  const dialog = document.getElementById('app-modal');
  document.getElementById('cancel-modal').addEventListener('click', () => dialog.close());
  document.getElementById('budget-form').addEventListener('submit', async (event) => {
    event.preventDefault(); const form = event.currentTarget;
    const month = form.elements.month.value; const categoryId = form.elements.categoryId.value; const amount = parseAmount(form.elements.amount.value);
    if (!month || amount <= 0) { showToast('Vui lòng nhập tháng và ngân sách hợp lệ.'); return; }
    const id = `${month}_${categoryId}`;
    await dbPut('budgets', { id, month, categoryId, amount });
    selectedMonth = month; dialog.close(); showToast('Đã lưu ngân sách.'); await render();
  });
}

async function openGoalModal(goal = null) {
  const html = modalShell(goal ? 'Sửa mục tiêu tiết kiệm' : 'Thêm mục tiêu tiết kiệm', `
    <form id="goal-form">
      <div class="field"><label>Tên mục tiêu *</label><input name="name" maxlength="70" value="${esc(goal?.name || '')}" placeholder="Ví dụ: Quỹ dự phòng" required></div>
      <div class="form-grid"><div class="field"><label>Số tiền mục tiêu (VNĐ)</label><input name="targetAmount" type="number" min="0" step="1" value="${Number(goal?.targetAmount || 0)}"></div><div class="field"><label>Đã tiết kiệm (VNĐ)</label><input name="currentAmount" type="number" min="0" step="1" value="${Number(goal?.currentAmount || 0)}"></div></div>
      <div class="field"><label>Ngày dự kiến hoàn thành</label><input name="targetDate" type="date" value="${esc(goal?.targetDate || '')}"></div>
      <div class="form-hint">Số tiền đã tiết kiệm ở đây là số theo dõi thủ công, không tự động thay đổi số dư tài khoản.</div>
      <div class="form-actions"><button type="button" class="ghost-btn" id="cancel-modal">Hủy</button><button type="submit" class="primary-btn">Lưu mục tiêu</button></div>
    </form>`);
  showModal(html);
  const dialog = document.getElementById('app-modal');
  document.getElementById('cancel-modal').addEventListener('click', () => dialog.close());
  document.getElementById('goal-form').addEventListener('submit', async (event) => {
    event.preventDefault(); const form = event.currentTarget;
    const targetAmount = Number(form.elements.targetAmount.value || 0); const currentAmount = Number(form.elements.currentAmount.value || 0);
    if (!form.elements.name.value.trim() || targetAmount < 0 || currentAmount < 0) { showToast('Thông tin mục tiêu chưa hợp lệ.'); return; }
    await dbPut('savingsGoals', { id: goal?.id || uid(), name: form.elements.name.value.trim(), targetAmount, currentAmount, targetDate: form.elements.targetDate.value });
    dialog.close(); showToast('Đã lưu mục tiêu.'); await render();
  });
}

async function openCategoryModal(category = null) {
  const html = modalShell(category ? 'Sửa danh mục' : 'Thêm danh mục', `
    <form id="category-form">
      <div class="field"><label>Tên danh mục *</label><input name="name" maxlength="50" value="${esc(category?.name || '')}" placeholder="Ví dụ: Thú cưng" required></div>
      <div class="form-grid"><div class="field"><label>Loại danh mục</label><select name="type"><option value="expense" ${!category || category.type === 'expense' ? 'selected' : ''}>Chi tiêu</option><option value="income" ${category?.type === 'income' ? 'selected' : ''}>Thu nhập</option></select></div><div class="field"><label>Biểu tượng</label><input name="icon" maxlength="4" value="${esc(category?.icon || '•')}" placeholder="Ví dụ: 🐾"></div></div>
      <div class="form-hint">Đổi tên danh mục không làm mất các giao dịch lịch sử đã liên kết với danh mục này.</div>
      <div class="form-actions"><button type="button" class="ghost-btn" id="cancel-modal">Hủy</button><button type="submit" class="primary-btn">Lưu danh mục</button></div>
    </form>`);
  showModal(html);
  const dialog = document.getElementById('app-modal');
  document.getElementById('cancel-modal').addEventListener('click', () => dialog.close());
  document.getElementById('category-form').addEventListener('submit', async (event) => {
    event.preventDefault(); const form = event.currentTarget;
    const name = form.elements.name.value.trim();
    if (!name) { showToast('Vui lòng nhập tên danh mục.'); return; }
    await dbPut('categories', { id: category?.id || uid(), name, type: form.elements.type.value, icon: form.elements.icon.value.trim() || '•', active: category ? category.active !== false : true });
    dialog.close(); showToast('Đã lưu danh mục.'); await render();
  });
}

async function openAssetModal() {
  const html = modalShell('Thêm tài sản', `
    <form id="asset-form">
      <div class="field"><label>Tên tài sản *</label><input name="name" maxlength="70" placeholder="Ví dụ: Xe máy" required></div>
      <div class="field"><label>Giá trị ước tính (VNĐ) *</label><input name="value" type="number" min="0" step="1" required></div>
      <div class="field"><label>Ngày định giá</label><input name="valuationDate" type="date" value="${todayISO()}"></div>
      <div class="field"><label>Ghi chú</label><input name="note" maxlength="120" placeholder="Thông tin bổ sung"></div>
      <div class="form-hint">Giá trị tài sản chỉ là số liệu tham khảo, không phải số dư tiền có thể chi tiêu.</div>
      <div class="form-actions"><button type="button" class="ghost-btn" id="cancel-modal">Hủy</button><button type="submit" class="primary-btn">Lưu tài sản</button></div>
    </form>`);
  showModal(html);
  const dialog = document.getElementById('app-modal');
  document.getElementById('cancel-modal').addEventListener('click', () => dialog.close());
  document.getElementById('asset-form').addEventListener('submit', async (event) => {
    event.preventDefault(); const form = event.currentTarget; const value = Number(form.elements.value.value);
    if (!form.elements.name.value.trim() || !Number.isFinite(value) || value < 0) { showToast('Thông tin tài sản chưa hợp lệ.'); return; }
    await dbPut('assets', { id: uid(), name: form.elements.name.value.trim(), value, valuationDate: form.elements.valuationDate.value, note: form.elements.note.value.trim() });
    dialog.close(); showToast('Đã lưu tài sản.'); await render();
  });
}

async function openDebtModal() {
  const accounts = (await dbGetAll('accounts')).filter((a) => a.active !== false);
  if (!accounts.length) { showToast('Hãy tạo tài khoản trước.'); return; }
  const html = modalShell('Thêm khoản vay / cho vay', `
    <form id="debt-form">
      <div class="field"><label>Loại khoản nợ *</label><select name="direction"><option value="payable">Tôi đi vay (tôi phải trả)</option><option value="receivable">Tôi cho vay (người khác phải trả tôi)</option></select></div>
      <div class="field"><label>Tên người / đơn vị liên quan *</label><input name="person" maxlength="70" placeholder="Tên người hoặc đơn vị" required></div>
      <div class="form-grid"><div class="field"><label>Số tiền gốc (VNĐ) *</label><input name="amount" type="number" min="1" step="1" required></div><div class="field"><label>Ngày phát sinh *</label><input name="date" type="date" value="${todayISO()}" required></div></div>
      <div class="field"><label>Tài khoản nhận / chi tiền *</label><select name="accountId">${accountOptions(accounts)}</select></div>
      <div class="field"><label>Ngày đến hạn (nếu có)</label><input name="dueDate" type="date"></div>
      <div class="field"><label>Ghi chú</label><input name="note" maxlength="120"></div>
      <div class="info-note">Khoản vay làm tăng số dư tài khoản và tăng nợ phải trả. Khoản cho vay làm giảm số dư tài khoản và tăng khoản phải thu. Hai trường hợp này không phải thu nhập hoặc chi phí.</div>
      <div class="form-actions"><button type="button" class="ghost-btn" id="cancel-modal">Hủy</button><button type="submit" class="primary-btn">Lưu khoản nợ</button></div>
    </form>`);
  showModal(html);
  const dialog = document.getElementById('app-modal');
  document.getElementById('cancel-modal').addEventListener('click', () => dialog.close());
  document.getElementById('debt-form').addEventListener('submit', async (event) => {
    event.preventDefault(); const form = event.currentTarget; const amount = parseAmount(form.elements.amount.value);
    if (!form.elements.person.value.trim() || amount <= 0 || !form.elements.date.value) { showToast('Vui lòng kiểm tra thông tin khoản nợ.'); return; }
    const direction = form.elements.direction.value; const debtId = uid();
    await dbPut('debts', { id: debtId, person: form.elements.person.value.trim(), direction, initialAmount: amount, date: form.elements.date.value, dueDate: form.elements.dueDate.value, note: form.elements.note.value.trim() });
    await dbPut('transactions', { id: uid(), type: direction === 'payable' ? 'debt_borrow' : 'debt_lend', amount, date: form.elements.date.value, accountId: form.elements.accountId.value, debtId, note: `${direction === 'payable' ? 'Vay từ ' : 'Cho vay '} ${form.elements.person.value.trim()}`, createdAt: new Date().toISOString() });
    dialog.close(); showToast('Đã lưu khoản vay / cho vay.'); await render();
  });
}

async function openDebtActionModal(debtId) {
  const [debts, accounts, transactions] = await Promise.all([dbGetAll('debts'), dbGetAll('accounts'), dbGetAll('transactions')]);
  const debt = debts.find((d) => d.id === debtId);
  if (!debt) return;
  const outstanding = debtOutstanding(debt, transactions);
  if (outstanding <= 0) { showToast('Khoản nợ đã được tất toán.'); return; }
  const activeAccounts = accounts.filter((a) => a.active !== false);
  const isPayable = debt.direction === 'payable';
  const html = modalShell(isPayable ? 'Ghi nhận trả nợ' : 'Ghi nhận thu hồi nợ', `
    <form id="debt-action-form">
      <div class="info-note">${isPayable ? 'Số tiền bạn còn phải trả' : 'Số tiền cần thu hồi'}: <strong>${formatMoney(outstanding)}</strong></div>
      <div class="field"><label>Số tiền ${isPayable ? 'trả' : 'thu hồi'} (VNĐ) *</label><input name="amount" type="number" min="1" max="${outstanding}" step="1" required></div>
      <div class="field"><label>Ngày giao dịch *</label><input name="date" type="date" value="${todayISO()}" required></div>
      <div class="field"><label>Tài khoản ${isPayable ? 'chi tiền' : 'nhận tiền'} *</label><select name="accountId">${accountOptions(activeAccounts)}</select></div>
      <div class="field"><label>Ghi chú</label><input name="note" maxlength="100"></div>
      <div class="form-actions"><button type="button" class="ghost-btn" id="cancel-modal">Hủy</button><button type="submit" class="primary-btn">Lưu giao dịch</button></div>
    </form>`);
  showModal(html);
  const dialog = document.getElementById('app-modal');
  document.getElementById('cancel-modal').addEventListener('click', () => dialog.close());
  document.getElementById('debt-action-form').addEventListener('submit', async (event) => {
    event.preventDefault(); const form = event.currentTarget; const amount = parseAmount(form.elements.amount.value);
    const freshTransactions = await dbGetAll('transactions');
    const freshOutstanding = debtOutstanding(debt, freshTransactions);
    if (amount <= 0 || amount > freshOutstanding) { showToast('Số tiền vượt quá dư nợ còn lại.'); return; }
    await dbPut('transactions', { id: uid(), type: isPayable ? 'debt_repay' : 'debt_collect', amount, date: form.elements.date.value, accountId: form.elements.accountId.value, debtId, note: form.elements.note.value.trim() || (isPayable ? 'Trả nợ' : 'Thu hồi nợ'), createdAt: new Date().toISOString() });
    dialog.close(); showToast('Đã ghi nhận giao dịch công nợ.'); await render();
  });
}

async function exportBackup() {
  const data = await getData();
  const backup = { app: 'SoThuChi', schemaVersion: 1, exportedAt: new Date().toISOString(), data };
  const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url; link.download = `so-thu-chi-backup-${todayISO()}.json`;
  document.body.appendChild(link); link.click(); link.remove(); URL.revokeObjectURL(url);
  showToast('Đã tạo file sao lưu. Hãy lưu file ở nơi an toàn.');
}

async function restoreBackup(file) {
  try {
    const text = await file.text();
    const backup = JSON.parse(text);
    if (backup.app !== 'SoThuChi' || !backup.data || !STORES.every((name) => Array.isArray(backup.data[name]))) throw new Error('File không đúng định dạng Sổ Thu Chi.');
    if (!confirm('Khôi phục sẽ thay thế toàn bộ dữ liệu hiện tại. Bạn có chắc chắn muốn tiếp tục?')) return;
    for (const name of STORES) {
      await dbClear(name);
      for (const item of backup.data[name]) await dbPut(name, item);
    }
    showToast('Đã khôi phục dữ liệu từ bản sao lưu.');
    await render();
  } catch (error) {
    showToast(error.message || 'Không thể đọc file sao lưu.');
  }
}

async function bindPageActions() {
  document.querySelectorAll('[data-action="quick-add"]').forEach((button) => button.addEventListener('click', () => openTransactionModal('expense')));
  document.querySelectorAll('[data-action="add-account"]').forEach((button) => button.addEventListener('click', () => openAccountModal()));
  document.querySelectorAll('[data-action="add-budget"]').forEach((button) => button.addEventListener('click', () => openBudgetModal()));
  document.querySelectorAll('[data-action="add-goal"]').forEach((button) => button.addEventListener('click', () => openGoalModal()));
  document.querySelectorAll('[data-action="add-asset"]').forEach((button) => button.addEventListener('click', () => openAssetModal()));
  document.querySelectorAll('[data-action="add-debt"]').forEach((button) => button.addEventListener('click', () => openDebtModal()));
  document.querySelectorAll('[data-action="add-category"]').forEach((button) => button.addEventListener('click', () => openCategoryModal()));
  document.querySelectorAll('[data-view]').forEach((button) => {
    if (button.closest('.bottom-nav')) return;
    button.addEventListener('click', () => navigate(button.dataset.view));
  });
  document.querySelectorAll('[data-edit-account]').forEach((button) => button.addEventListener('click', async () => {
    const accounts = await dbGetAll('accounts'); const account = accounts.find((a) => a.id === button.dataset.editAccount); if (account) openAccountModal(account);
  }));
  document.querySelectorAll('[data-edit-tx]').forEach((button) => button.addEventListener('click', async () => {
    const transactions = await dbGetAll('transactions'); const tx = transactions.find((item) => item.id === button.dataset.editTx);
    if (tx && ['income', 'expense', 'transfer'].includes(tx.type)) openTransactionModal(tx.type, tx);
  }));
  document.querySelectorAll('[data-delete-tx]').forEach((button) => button.addEventListener('click', async () => {
    if (!confirm('Xóa giao dịch này? Số dư tài khoản sẽ được tính lại.')) return;
    await dbDelete('transactions', button.dataset.deleteTx); showToast('Đã xóa giao dịch.'); await render();
  }));
  document.querySelectorAll('[data-delete-budget]').forEach((button) => button.addEventListener('click', async () => {
    await dbDelete('budgets', button.dataset.deleteBudget); showToast('Đã xóa ngân sách.'); await render();
  }));
  document.querySelectorAll('[data-edit-goal]').forEach((button) => button.addEventListener('click', async () => {
    const goals = await dbGetAll('savingsGoals'); const goal = goals.find((g) => g.id === button.dataset.editGoal); if (goal) openGoalModal(goal);
  }));
  document.querySelectorAll('[data-delete-asset]').forEach((button) => button.addEventListener('click', async () => {
    if (!confirm('Xóa thông tin tài sản này?')) return;
    await dbDelete('assets', button.dataset.deleteAsset); showToast('Đã xóa tài sản.'); await render();
  }));
  document.querySelectorAll('[data-edit-category]').forEach((button) => button.addEventListener('click', async () => {
    const categories = await dbGetAll('categories'); const category = categories.find((c) => c.id === button.dataset.editCategory); if (category) openCategoryModal(category);
  }));
  document.querySelectorAll('[data-toggle-category]').forEach((button) => button.addEventListener('click', async () => {
    const categories = await dbGetAll('categories'); const category = categories.find((c) => c.id === button.dataset.toggleCategory);
    if (category) { category.active = category.active === false; await dbPut('categories', category); showToast(category.active ? 'Đã hiện danh mục.' : 'Đã ẩn danh mục.'); await render(); }
  }));
  document.querySelectorAll('[data-debt-action]').forEach((button) => button.addEventListener('click', () => openDebtActionModal(button.dataset.debtAction)));
  const exportButton = document.getElementById('export-backup');
  if (exportButton) exportButton.addEventListener('click', exportBackup);
  const importButton = document.getElementById('import-backup');
  if (importButton) importButton.addEventListener('click', () => document.getElementById('restore-file').click());
  const clearButton = document.getElementById('clear-data');
  if (clearButton) clearButton.addEventListener('click', async () => {
    const confirmation = prompt('Để xác nhận xóa toàn bộ dữ liệu, hãy nhập XOA.');
    if (confirmation !== 'XOA') { showToast('Đã hủy thao tác.'); return; }
    for (const store of STORES) await dbClear(store);
    await seedDefaults(); showToast('Đã xóa dữ liệu và tạo bộ dữ liệu trống.'); await render();
  });
}

function bindGlobalNavigation() {
  document.querySelectorAll('.bottom-nav [data-view]').forEach((button) => button.addEventListener('click', () => navigate(button.dataset.view)));
  document.getElementById('restore-file').addEventListener('change', async (event) => {
    const file = event.target.files?.[0];
    if (file) await restoreBackup(file);
    event.target.value = '';
  });
}

async function init() {
  try {
    if (!('indexedDB' in window)) throw new Error('Trình duyệt này không hỗ trợ lưu dữ liệu cục bộ.');
    await openDB();
    await seedDefaults();
    bindGlobalNavigation();
    await render();
    if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
      navigator.serviceWorker.register('./sw.js').catch(() => showToast('Không thể bật chế độ ngoại tuyến.'));
    }
  } catch (error) {
    document.getElementById('app-view').innerHTML = `<section class="section-card">${renderEmpty('!', 'Không thể khởi chạy ứng dụng', esc(error.message || 'Lỗi không xác định'))}</section>`;
  }
}

document.addEventListener('DOMContentLoaded', init);
