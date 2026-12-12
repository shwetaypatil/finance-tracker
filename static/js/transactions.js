const currency = "\u20B9";
const pageSize = 10;
let currentPage = 1;
let currentQuery = "";
let currentTransactions = [];
const today = new Date();

let selectedMonth = today.getMonth() + 1;
let selectedYear = today.getFullYear();
let selectedType = "";

document.addEventListener("DOMContentLoaded", () => {

    const monthFilter = document.getElementById("monthFilter");

    // Display current month by default
    monthFilter.value =
        `${selectedYear}-${String(selectedMonth).padStart(2, "0")}`;

    // Handle manual month selection
    monthFilter.addEventListener("change", () => {

        if (!monthFilter.value) return;

        const [year, month] = monthFilter.value.split("-");

        selectedYear = Number(year);
        selectedMonth = Number(month);

        currentPage = 1;

        loadTransactions(currentQuery, 1);
    });

    const typeFilter = document.getElementById("typeFilter");

    typeFilter.addEventListener("change", () => {

        selectedType = typeFilter.value;

        currentPage = 1;

        loadTransactions(currentQuery, 1);
    });

    // Load current month's transactions
    loadTransactions();
});

function formatDate(dateString) {
    const date = new Date(dateString);
    return date.toLocaleDateString("en-IN", {
        day: "2-digit",
        month: "short",
        year: "numeric"
    });
}

function loadTransactions(query = "", page = 1) {
    currentQuery = query;
    currentPage = page;

    const params = new URLSearchParams({
        search: query,
        page: page,
        page_size: pageSize,
        month: selectedMonth,
        year: selectedYear,
        type: selectedType
    });

    fetch(`/api/transactions?${params.toString()}`, {
        credentials: "include"
    })
    .then(res => res.json())
    .then(data => {

        const rows = Array.isArray(data) ? data : (data.transactions || []);
        currentTransactions = rows;
        const total = Array.isArray(data) ? rows.length : (data.total || rows.length);
        const pageSizeFromApi = Array.isArray(data) ? rows.length || pageSize : (data.page_size || pageSize);
        const pageFromApi = Array.isArray(data) ? 1 : (data.page || 1);
        const totalPages = Math.max(1, Math.ceil(total / pageSizeFromApi));

        if (pageFromApi > totalPages && totalPages > 0) {
            loadTransactions(query, totalPages);
            return;
        }

        if (data && data.month_summary) {
            updateSummaryCardsFromSummary(data.month_summary);
        } else {
            updateSummaryCards(rows);
        }

        const tbody = document.getElementById("transactionTableBody");

        if (!tbody) return;

        tbody.innerHTML = "";
        updateBulkActions();

        if (rows.length === 0) {
            tbody.innerHTML = `
                <tr>
                    <td colspan="6" class="text-center py-6 text-gray-400">
                        No transactions found
                    </td>
                </tr>
            `;
            if (!data || !data.month_summary) {
                updateSummaryCards([]);
            }
            renderPagination(total, pageFromApi, pageSizeFromApi);
            return;
        }

        renderPagination(total, pageFromApi, pageSizeFromApi);

        rows.forEach(tx => {
            const typeLabel = String(tx.type || "");
            const isExpense = typeLabel.toLowerCase() === "expense";
            const amountClass = isExpense ? "text-red-500" : "text-green-500";
            const badgeClass = isExpense
                ? "bg-red-100 text-red-800"
                : "bg-green-100 text-green-800";

            const row = `
                <tr class="border-b dark:border-gray-800 hover:bg-gray-50 dark:hover:bg-gray-800/50">
                    <td class="p-4">
                        <input type="checkbox" class="transaction-checkbox w-4 h-4 text-primary" value="${tx.id}">
                    </td>

                    <td class="px-6 py-4">
                        <div class="font-medium">${tx.title}</div>
                        <div class="text-xs text-gray-500">${tx.category}</div>
                    </td>

                    <td class="px-6 py-4 font-semibold ${amountClass}">
                        ${isExpense ? "-" : "+"}${currency}${tx.amount}
                    </td>

                    <td class="px-6 py-4">
                        ${formatDate(tx.date)}
                    </td>

                    <td class="px-6 py-4">
                        <span class="px-2 py-1 rounded-full text-xs ${badgeClass}">
                            ${typeLabel}
                        </span>
                    </td>

                    <td class="px-6 py-4 text-right space-x-2">
                        <a href="/edittransaction?id=${tx.id}" 
                            class="text-blue-500 hover:underline">
                            Edit
                        </a>
                        <button onclick="deleteTransaction(${tx.id})"
                            class="text-red-500 hover:underline">
                            Delete
                        </button>
                    </td>

                </tr>
            `;

            tbody.innerHTML += row;
        });
    })
    .catch(err => console.error("Error loading transactions:", err));
}

function getSelectedIds() {
    return Array.from(
        document.querySelectorAll(
            ".transaction-checkbox:checked"
        )
    ).map(checkbox => Number(checkbox.value));
}

function updateBulkActions() {
    const selectedIds = getSelectedIds();

    const bulkActions =
        document.getElementById("bulkActions");

    const selectedCount =
        document.getElementById("selectedCount");

    selectedCount.textContent =
        `${selectedIds.length} selected`;

    bulkActions.classList.toggle(
        "hidden",
        selectedIds.length === 0
    );

    const checkboxes = document.querySelectorAll(
        ".transaction-checkbox"
    );

    const selectAll =
        document.getElementById("checkbox-all");

    selectAll.checked =
        checkboxes.length > 0 &&
        selectedIds.length === checkboxes.length;

    selectAll.indeterminate =
        selectedIds.length > 0 &&
        selectedIds.length < checkboxes.length;
}

function updateSummaryCards(rows) {
    const totalIncomeEl = document.getElementById("totalIncomeMonth");
    const totalExpenseEl = document.getElementById("totalExpenseMonth");
    const balanceEl = document.getElementById("balanceMonth");

    if (!totalIncomeEl && !totalExpenseEl && !balanceEl) {
        return;
    }

    const currentMonth = selectedMonth - 1;
    const currentYear = selectedYear;

    let income = 0;
    let expense = 0;

    rows.forEach(tx => {
        const date = new Date(tx.date);
        if (Number.isNaN(date.getTime())) {
            return;
        }

        if (date.getMonth() !== currentMonth || date.getFullYear() !== currentYear) {
            return;
        }

        const type = String(tx.type || "").toLowerCase();
        const amount = Number(tx.amount) || 0;

        if (type === "expense") {
            expense += amount;
        } else if (type === "income") {
            income += amount;
        }
    });

    const balance = income - expense;
    const formatter = new Intl.NumberFormat("en-IN", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2
    });

    if (totalIncomeEl) totalIncomeEl.innerText = `${currency}${formatter.format(income)}`;
    if (totalExpenseEl) totalExpenseEl.innerText = `${currency}${formatter.format(expense)}`;
    if (balanceEl) balanceEl.innerText = `${currency}${formatter.format(balance)}`;
}

function updateSummaryCardsFromSummary(summary) {
    const totalIncomeEl = document.getElementById("totalIncomeMonth");
    const totalExpenseEl = document.getElementById("totalExpenseMonth");
    const balanceEl = document.getElementById("balanceMonth");

    if (!totalIncomeEl && !totalExpenseEl && !balanceEl) {
        return;
    }

    const income = Number(summary.income) || 0;
    const expense = Number(summary.expense) || 0;
    const balance = Number(summary.balance) || (income - expense);

    const formatter = new Intl.NumberFormat("en-IN", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2
    });

    if (totalIncomeEl) totalIncomeEl.innerText = `${currency}${formatter.format(income)}`;
    if (totalExpenseEl) totalExpenseEl.innerText = `${currency}${formatter.format(expense)}`;
    if (balanceEl) balanceEl.innerText = `${currency}${formatter.format(balance)}`;
}

function renderPagination(total, page, pageSize) {
    const list = document.getElementById("transactionsPaginationList");
    const info = document.getElementById("transactionsPaginationInfo");

    if (!list) return;

    const totalPages = Math.max(1, Math.ceil(total / pageSize));
    const start = total === 0 ? 0 : (page - 1) * pageSize + 1;
    const end = total === 0 ? 0 : Math.min(total, page * pageSize);

    if (info) {
        info.textContent = `Showing ${start}-${end} of ${total}`;
    }

    list.innerHTML = "";

    const createItem = (label, targetPage, disabled, active) => {
        const li = document.createElement("li");
        const btn = document.createElement("button");
        btn.type = "button";
        btn.textContent = label;
        btn.className = "flex items-center justify-center px-3 h-8 leading-tight border border-gray-300 dark:border-gray-700";

        if (active) {
            btn.className += " text-primary bg-primary/10 dark:bg-gray-700 dark:text-white";
        } else {
            btn.className += " text-gray-500 bg-white hover:bg-gray-100 hover:text-gray-700 dark:bg-gray-800 dark:text-gray-400 dark:hover:bg-gray-700 dark:hover:text-white";
        }

        if (disabled) {
            btn.disabled = true;
            btn.className += " opacity-50 cursor-not-allowed";
        } else {
            btn.addEventListener("click", () => loadTransactions(currentQuery, targetPage));
        }

        li.appendChild(btn);
        return li;
    };

    list.appendChild(createItem("Previous", Math.max(1, page - 1), page === 1, false));

    let startPage = Math.max(1, page - 2);
    let endPage = Math.min(totalPages, startPage + 4);
    startPage = Math.max(1, endPage - 4);

    for (let p = startPage; p <= endPage; p += 1) {
        list.appendChild(createItem(String(p), p, false, p === page));
    }

    list.appendChild(createItem("Next", Math.min(totalPages, page + 1), page === totalPages, false));
}

function deleteTransaction(id) {
    if (!confirm("Delete this transaction?")) return;

    fetch(`/api/transactions/${id}`, {
        method: "DELETE",
        credentials: "include"
    })
    .then(res => res.json())
    .then(() => {
        loadTransactions(currentQuery, currentPage);
    })
    .catch(err => console.error("Error deleting transaction:", err));
}

const searchInput = document.getElementById("searchInput");
if (searchInput) {
    searchInput.addEventListener("input", (e) => {
        loadTransactions(e.target.value, 1);
    });
}

document.addEventListener("change", (e) => {

    if (e.target.id === "checkbox-all") {

        document.querySelectorAll(
            ".transaction-checkbox"
        ).forEach(checkbox => {
            checkbox.checked = e.target.checked;
        });

        updateBulkActions();
    }

    if (e.target.classList.contains(
        "transaction-checkbox"
    )) {
        updateBulkActions();
    }
});

document.getElementById("bulkDeleteBtn")
    .addEventListener("click", async () => {

    const ids = getSelectedIds();

    if (ids.length === 0) return;

    if (!confirm(
        `Delete ${ids.length} selected transactions?`
    )) return;

    try {
        const response = await fetch(
            "/api/transactions/bulk-delete",
            {
                method: "DELETE",
                credentials: "include",
                headers: {
                    "Content-Type": "application/json"
                },
                body: JSON.stringify({ ids })
            }
        );

        const data = await response.json();

        if (!response.ok) {
            throw new Error(data.error || "Delete failed");
        }

        alert(data.message);

        loadTransactions(currentQuery, currentPage);

    } catch (error) {
        console.error(error);
        alert(error.message);
    }
});

const bulkEditModal =
    document.getElementById("bulkEditModal");

const bulkEditFields =
    document.getElementById("bulkEditFields");

const bulkEditForm =
    document.getElementById("bulkEditForm");

document.getElementById("bulkUpdateBtn")
    .addEventListener("click", () => {

    const ids = getSelectedIds();

    const selectedTransactions =
        currentTransactions.filter(tx =>
            ids.includes(Number(tx.id))
        );

    if (selectedTransactions.length === 0) return;

    bulkEditFields.innerHTML = "";

    selectedTransactions.forEach((tx, index) => {

        const container = document.createElement("div");

        container.className =
            "bulk-edit-row border dark:border-gray-700 rounded-lg p-4";

        container.dataset.id = tx.id;

        container.innerHTML = `
            <h3 class="font-semibold mb-3">
                Transaction ${index + 1}
            </h3>

            <div class="grid grid-cols-1 md:grid-cols-2 gap-4">

                <div>
                    <label>Title</label>
                    <input name="title" required
                           class="w-full rounded-lg dark:bg-gray-800">
                </div>

                <div>
                    <label>Amount</label>
                    <input name="amount"
                           type="number"
                           min="0.01"
                           step="0.01"
                           required
                           class="w-full rounded-lg dark:bg-gray-800">
                </div>

                <div>
                    <label>Category</label>
                    <input name="category" required
                           class="w-full rounded-lg dark:bg-gray-800">
                </div>

                <div>
                    <label>Type</label>
                    <select name="type"
                            class="w-full rounded-lg dark:bg-gray-800">
                        <option value="Income">Income</option>
                        <option value="Expense">Expense</option>
                    </select>
                </div>

                <div>
                    <label>Date</label>
                    <input name="date"
                           type="date"
                           required
                           class="w-full rounded-lg dark:bg-gray-800">
                </div>

            </div>
        `;

        container.querySelector('[name="title"]').value =
            tx.title;

        container.querySelector('[name="amount"]').value =
            tx.amount;

        container.querySelector('[name="category"]').value =
            tx.category;

        container.querySelector('[name="type"]').value =
            String(tx.type).toLowerCase() === "income"
                ? "Income"
                : "Expense";

        container.querySelector('[name="date"]').value =
            new Date(tx.date).toISOString().slice(0, 10);

        bulkEditFields.appendChild(container);
    });

    bulkEditModal.classList.remove("hidden");
    bulkEditModal.classList.add("flex");
});

function closeBulkEditModal() {

    bulkEditModal.classList.add("hidden");
    bulkEditModal.classList.remove("flex");

    bulkEditFields.innerHTML = "";
}

document.getElementById("closeBulkEdit")
    .addEventListener("click", closeBulkEditModal);

document.getElementById("cancelBulkEdit")
    .addEventListener("click", closeBulkEditModal);

bulkEditForm.addEventListener("submit", async (e) => {

    e.preventDefault();

    const rows = document.querySelectorAll(".bulk-edit-row");

    const transactions = Array.from(rows).map(row => ({
        id: Number(row.dataset.id),

        title: row.querySelector('[name="title"]').value,

        amount: row.querySelector('[name="amount"]').value,

        category: row.querySelector('[name="category"]').value,

        type: row.querySelector('[name="type"]').value,

        date: row.querySelector('[name="date"]').value
    }));

    const saveButton = document.getElementById("saveBulkEdit");

    saveButton.disabled = true;

    try {

        const response = await fetch(
            "/api/transactions/bulk-update",
            {
                method: "PUT",
                credentials: "include",
                headers: {
                    "Content-Type": "application/json"
                },
                body: JSON.stringify({ transactions })
            }
        );

        if (!response.ok) {
            const error = await response.json().catch(() => ({}));
            throw new Error(error.error || "Update failed");
        }

        const data = await response.json();

        alert(data.message);

        closeBulkEditModal();

        loadTransactions(currentQuery, currentPage);

    } catch (error) {

        console.error(error);
        alert(error.message);

    } finally {

        saveButton.disabled = false;
    }
});
