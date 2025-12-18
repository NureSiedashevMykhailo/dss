const API_BASE_URL = 'http://localhost:3000/api';
let loansChart = null;

// Helper function to escape HTML
function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
}

// Theme management
function initTheme() {
    const theme = localStorage.getItem('theme') || 'light';
    document.documentElement.setAttribute('data-theme', theme);
    updateThemeIcon(theme);
}

function toggleTheme() {
    const currentTheme = document.documentElement.getAttribute('data-theme');
    const newTheme = currentTheme === 'dark' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', newTheme);
    localStorage.setItem('theme', newTheme);
    updateThemeIcon(newTheme);
}

function updateThemeIcon(theme) {
    const icon = document.getElementById('themeIcon');
    if (icon) {
        icon.className = theme === 'dark' ? 'fas fa-sun' : 'fas fa-moon';
    }
}

// Sidebar toggle
function toggleSidebar() {
    const sidebar = document.getElementById('sidebar');
    sidebar.classList.toggle('active');
}

// Navigation
function setActiveNavItem(activeItem) {
    document.querySelectorAll('.nav-item').forEach(item => {
        item.classList.remove('active');
    });
    if (activeItem) {
        activeItem.classList.add('active');
    }
}

function updatePageTitle(title) {
    document.getElementById('pageTitle').textContent = title;
}

function hideAllSections() {
    document.querySelectorAll('.content-section').forEach(section => {
        section.style.display = 'none';
    });
}

// Show Dashboard
async function showDashboard() {
    hideAllSections();
    document.getElementById('dashboardSection').style.display = 'block';
    setActiveNavItem(document.querySelector('.nav-item[onclick*="showDashboard"]'));
    updatePageTitle('Dashboard');
    
    await loadDashboardStats();
}

async function loadDashboardStats() {
    try {
        // Load books
        const booksResponse = await fetch(`${API_BASE_URL}/books`);
        const books = booksResponse.ok ? await booksResponse.json() : [];
        
        // Update stats
        document.getElementById('totalBooks').textContent = books.length || 0;
        
        // Calculate active loans
        let totalLoans = 0;
        let activeLoans = 0;
        for (const book of books.slice(0, 10)) {
            try {
                const bookResponse = await fetch(`${API_BASE_URL}/books/${book.book_id || book.id}`);
                if (bookResponse.ok) {
                    const bookData = await bookResponse.json();
                    const loans = bookData.loans || [];
                    totalLoans += loans.length;
                    activeLoans += loans.filter(l => !l.return_date).length;
                }
            } catch (e) {
                // Skip if error
            }
        }
        
        document.getElementById('totalLoans').textContent = activeLoans;
        
        // Estimate readers and authors (simplified)
        document.getElementById('totalReaders').textContent = Math.floor(totalLoans * 0.8) || 0;
        document.getElementById('totalAuthors').textContent = new Set(books.map(b => b.author_id).filter(Boolean)).size || 0;
        
        // Load recent books
        const recentBooks = books.slice(0, 5);
        const recentBooksHtml = recentBooks.length > 0 
            ? recentBooks.map(book => `
                <div class="recent-book-item">
                    <div class="recent-book-info">
                        <h6>${book.title || book.book_title || 'Без назви'}</h6>
                        <p>${book.author_name || 'Невідомо'} • ${book.publication_year || 'Невідомо'}</p>
                    </div>
                </div>
            `).join('')
            : '<p class="text-muted p-3">Немає книг</p>';
        document.getElementById('recentBooks').innerHTML = recentBooksHtml;
        
        // Create chart
        createLoansChart(books.slice(0, 7));
    } catch (error) {
        console.error('Error loading dashboard stats:', error);
    }
}

function createLoansChart(books) {
    const ctx = document.getElementById('loansChart');
    if (!ctx) return;
    
    if (loansChart) {
        loansChart.destroy();
    }
    
    // Prepare data
    const labels = books.map(b => (b.title || b.book_title || 'Книга').substring(0, 20));
    const data = books.map(() => Math.floor(Math.random() * 10) + 1); // Mock data
    
    loansChart = new Chart(ctx, {
        type: 'line',
        data: {
            labels: labels,
            datasets: [{
                label: 'Видачі',
                data: data,
                borderColor: 'rgb(14, 165, 233)',
                backgroundColor: 'rgba(14, 165, 233, 0.1)',
                tension: 0.4,
                fill: true
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: true,
            plugins: {
                legend: {
                    display: false
                }
            },
            scales: {
                y: {
                    beginAtZero: true,
                    ticks: {
                        stepSize: 1
                    }
                }
            }
        }
    });
}

// Show alert message
function showAlert(message, type = 'danger') {
    const alertContainer = document.getElementById('alertContainer');
    const alertClass = type === 'success' ? 'alert-success' : type === 'warning' ? 'alert-warning' : 'alert-danger';
    alertContainer.innerHTML = `
        <div class="alert ${alertClass} alert-dismissible fade show" role="alert">
            ${message}
            <button type="button" class="btn-close" data-bs-dismiss="alert"></button>
        </div>
    `;
    setTimeout(() => {
        const alert = alertContainer.querySelector('.alert');
        if (alert) {
            alert.remove();
        }
    }, 5000);
}

// Load and display books
async function showBooks() {
    hideAllSections();
    document.getElementById('booksSection').style.display = 'block';
    setActiveNavItem(document.querySelector('.nav-item[onclick*="showBooks"]'));
    updatePageTitle('Книги');

    const booksList = document.getElementById('booksList');
    booksList.innerHTML = '<div class="loading"><div class="spinner-border text-primary" role="status"></div></div>';

    try {
        const response = await fetch(`${API_BASE_URL}/books`);
        if (!response.ok) throw new Error('Failed to fetch books');
        
        const books = await response.json();
        
        if (books.length === 0) {
            booksList.innerHTML = '<div class="col-12"><p class="text-muted">Книги не знайдені</p></div>';
            return;
        }

        booksList.innerHTML = books.map(book => `
            <div class="book-card-modern" onclick="showBookDetails(${book.book_id || book.id})">
                <h5>${escapeHtml(book.title || book.book_title || 'Без назви')}</h5>
                <p><strong>Автор:</strong> ${escapeHtml(book.author_name || 'Невідомо')}</p>
                <p><strong>Видавництво:</strong> ${escapeHtml(book.publisher || book.publisher_name || 'Невідомо')}</p>
                <p><strong>Рік:</strong> ${book.publication_year || 'Невідомо'}</p>
                ${book.quantity ? `<p><strong>Кількість:</strong> ${book.quantity}</p>` : ''}
            </div>
        `).join('');
    } catch (error) {
        showAlert(`Помилка завантаження книг: ${error.message}`);
        booksList.innerHTML = '<div class="col-12"><p class="text-danger">Помилка завантаження даних</p></div>';
    }
}

// Show book details with loans
async function showBookDetails(bookId) {
    hideAllSections();
    document.getElementById('bookDetailsSection').style.display = 'block';
    updatePageTitle('Деталі книги');

    const bookDetails = document.getElementById('bookDetails');
    bookDetails.innerHTML = '<div class="loading"><div class="spinner-border text-primary" role="status"></div></div>';

    try {
        const response = await fetch(`${API_BASE_URL}/books/${bookId}`);
        if (!response.ok) throw new Error('Failed to fetch book details');
        
        const data = await response.json();
        const book = data.book;
        const loans = data.loans || [];

        // Determine current status based on loans
        const currentLoan = loans.find(l => !l.return_date);
        const statusBadge = currentLoan 
            ? `<span class="badge bg-warning text-dark"><i class="fas fa-user"></i> На руках у: ${escapeHtml(currentLoan.reader_name)} (ID: ${currentLoan.reader_id})</span>`
            : `<span class="badge bg-success"><i class="fas fa-check-circle"></i> В бібліотеці</span>`;

        bookDetails.innerHTML = `
            <div class="card-modern mb-3">
                <div class="card-header-modern d-flex justify-content-between align-items-center">
                    <h5 class="mb-0"><i class="fas fa-book"></i> ${escapeHtml(book.title || book.book_title || 'Без назви')}</h5>
                    ${statusBadge}
                </div>
                <div class="card-body-modern">
                    <div class="row">
                        <div class="col-md-6">
                            <p><strong>ID книги:</strong> ${book.book_id || book.id}</p>
                            <p><strong>Автор:</strong> ${escapeHtml(book.author_name || 'Невідомо')}</p>
                            <p><strong>Видавництво:</strong> ${escapeHtml(book.publisher || book.publisher_name || 'Невідомо')}</p>
                        </div>
                        <div class="col-md-6">
                            <p><strong>Рік видання:</strong> ${book.publication_year || 'Невідомо'}</p>
                            <p><strong>Кількість в фонді:</strong> ${book.quantity || '0'}</p>
                            ${book.description ? `<p class="text-muted"><small><strong>Метадані (опис):</strong> ${escapeHtml(String(book.description))}</small></p>` : ''}
                        </div>
                    </div>
                </div>
            </div>
            <div class="card-modern">
                <div class="card-header-modern">
                    <h5><i class="fas fa-hand-holding"></i> Видачі цієї книги (${loans.length})</h5>
                </div>
                <div class="card-body-modern">
                    ${loans.length > 0 ? `
                        <div class="table-responsive">
                            <table class="table-modern">
                                <thead>
                                    <tr>
                                        <th>ID</th>
                                        <th>Читач (ID)</th>
                                        <th>Телефон</th>
                                        <th>Дата видачі</th>
                                        <th>Дата повернення</th>
                                        <th>БД</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    ${loans.map(loan => `
                                        <tr>
                                            <td>${loan.loan_id || loan.id}</td>
                                            <td>${escapeHtml(loan.reader_name || 'Невідомо')} (ID: ${loan.reader_id || '?'})</td>
                                            <td>${escapeHtml(loan.reader_phone || 'Невідомо')}</td>
                                            <td>${loan.loan_date ? new Date(loan.loan_date).toLocaleDateString('uk-UA') : 'Невідомо'}</td>
                                            <td>${loan.return_date ? new Date(loan.return_date).toLocaleDateString('uk-UA') : 'Не повернено'}</td>
                                            <td><span class="badge ${loan.source_db === 'lb1' ? 'bg-info' : 'bg-secondary'}">${loan.source_db || 'lb2'}</span></td>
                                        </tr>
                                    `).join('')}
                                </tbody>
                            </table>
                        </div>
                    ` : '<p class="text-muted">Немає видач для цієї книги</p>'}
                </div>
            </div>
        `;
    } catch (error) {
        showAlert(`Помилка завантаження деталей: ${error.message}`);
        bookDetails.innerHTML = '<p class="text-danger">Помилка завантаження даних</p>';
    }
}

// Show functions section
async function showFunctions() {
    hideAllSections();
    document.getElementById('functionsSection').style.display = 'block';
    setActiveNavItem(document.querySelector('.nav-item[onclick*="showFunctions"]'));
    updatePageTitle('Функції');

    await loadFunctions();
}

// Load available functions
async function loadFunctions() {
    try {
        const response = await fetch(`${API_BASE_URL}/functions/list`);
        if (!response.ok) {
            const errorData = await response.json().catch(() => ({}));
            throw new Error(errorData.message || 'Failed to fetch functions');
        }
        
        const functions = await response.json();
        console.log('Loaded functions:', functions);
        
        const scalarSelect = document.getElementById('scalarFunctionSelect');
        const tableSelect = document.getElementById('tableFunctionSelect');

        scalarSelect.innerHTML = '<option value="">Виберіть скалярну функцію</option>';
        tableSelect.innerHTML = '<option value="">Виберіть табличну функцію</option>';

        if (!functions || functions.length === 0) {
            scalarSelect.innerHTML += '<option value="" disabled>Функції не знайдені</option>';
            tableSelect.innerHTML += '<option value="" disabled>Функції не знайдені</option>';
            showAlert('Функції не знайдені в базі даних', 'warning');
            return;
        }

        functions.forEach(func => {
            const args = func.arguments || '';
            const option = `<option value="${func.function_name}" data-args="${args}">${func.function_name}(${args})</option>`;
            if (func.type === 'scalar') {
                scalarSelect.innerHTML += option;
            } else if (func.type === 'table') {
                tableSelect.innerHTML += option;
            }
        });

        scalarSelect.onchange = () => updateFunctionParams('scalar');
        tableSelect.onchange = () => updateFunctionParams('table');
    } catch (error) {
        console.error('Error loading functions:', error);
        showAlert(`Помилка завантаження функцій: ${error.message}`);
    }
}

// Update function parameters form
function updateFunctionParams(type) {
    const select = document.getElementById(`${type}FunctionSelect`);
    const paramsDiv = document.getElementById(`${type}Params`);
    const selectedOption = select.options[select.selectedIndex];
    
    if (!selectedOption.value) {
        paramsDiv.innerHTML = '';
        return;
    }

    const args = selectedOption.getAttribute('data-args');
    if (!args) {
        paramsDiv.innerHTML = '<p class="text-muted">Функція не потребує параметрів</p>';
        return;
    }

    // Parse arguments (simple parsing)
    const argList = args.split(',').map(arg => arg.trim().split(' ')[0]);
    paramsDiv.innerHTML = argList.map((arg, index) => `
        <div class="form-group-modern">
            <label class="form-label-modern">${arg}</label>
            <input type="text" class="form-input-modern" id="${type}Param${index}" placeholder="Введіть значення">
        </div>
    `).join('');
}

// Execute scalar function
async function executeScalarFunction() {
    const select = document.getElementById('scalarFunctionSelect');
    const functionName = select.value;
    const resultDiv = document.getElementById('scalarResult');

    if (!functionName) {
        showAlert('Виберіть функцію');
        return;
    }

    resultDiv.innerHTML = '<div class="spinner-border spinner-border-sm text-primary"></div> Завантаження...';

    try {
        const args = select.options[select.selectedIndex].getAttribute('data-args');
        const argList = args ? args.split(',').map(arg => arg.trim().split(' ')[0]) : [];
        const params = argList.map((_, index) => {
            const input = document.getElementById(`scalarParam${index}`);
            return input ? input.value : null;
        }).filter(p => p !== null && p !== '');

        const paramsStr = encodeURIComponent(JSON.stringify(params));
        const response = await fetch(`${API_BASE_URL}/functions/scalar?name=${functionName}&params=${paramsStr}`);
        
        if (!response.ok) {
            const error = await response.json();
            throw new Error(error.message || 'Помилка виконання функції');
        }

        const data = await response.json();
        resultDiv.innerHTML = `
            <div class="alert alert-success">
                <strong>Результат:</strong> ${data.result}
            </div>
        `;
    } catch (error) {
        resultDiv.innerHTML = `
            <div class="alert alert-danger">
                <strong>Помилка:</strong> ${error.message}
            </div>
        `;
    }
}

// Execute table function
async function executeTableFunction() {
    const select = document.getElementById('tableFunctionSelect');
    const functionName = select.value;
    const resultDiv = document.getElementById('tableResult');

    if (!functionName) {
        showAlert('Виберіть функцію');
        return;
    }

    resultDiv.innerHTML = '<div class="spinner-border spinner-border-sm text-primary"></div> Завантаження...';

    try {
        const args = select.options[select.selectedIndex].getAttribute('data-args');
        const argList = args ? args.split(',').map(arg => arg.trim().split(' ')[0]) : [];
        const params = argList.map((_, index) => {
            const input = document.getElementById(`tableParam${index}`);
            return input ? input.value : null;
        }).filter(p => p !== null && p !== '');

        const paramsStr = encodeURIComponent(JSON.stringify(params));
        const response = await fetch(`${API_BASE_URL}/functions/table?name=${functionName}&params=${paramsStr}`);
        
        if (!response.ok) {
            const error = await response.json();
            throw new Error(error.message || 'Помилка виконання функції');
        }

        const data = await response.json();
        
        if (data.data.length === 0) {
            resultDiv.innerHTML = '<p class="text-muted">Результатів не знайдено</p>';
            return;
        }

        const columns = Object.keys(data.data[0]);
        resultDiv.innerHTML = `
            <div class="table-responsive">
                <table class="table-modern">
                    <thead>
                        <tr>${columns.map(col => `<th>${col}</th>`).join('')}</tr>
                    </thead>
                    <tbody>
                        ${data.data.map(row => `
                            <tr>${columns.map(col => `<td>${row[col] || ''}</td>`).join('')}</tr>
                        `).join('')}
                    </tbody>
                </table>
            </div>
        `;
    } catch (error) {
        resultDiv.innerHTML = `
            <div class="alert alert-danger">
                <strong>Помилка:</strong> ${error.message}
            </div>
        `;
    }
}

// Show procedures section
async function showProcedures() {
    hideAllSections();
    document.getElementById('proceduresSection').style.display = 'block';
    setActiveNavItem(document.querySelector('.nav-item[onclick*="showProcedures"]'));
    updatePageTitle('Процедури');

    await loadProcedures();
}

// Load available procedures
async function loadProcedures() {
    try {
        const response = await fetch(`${API_BASE_URL}/procedures/list`);
        if (!response.ok) {
            const errorData = await response.json().catch(() => ({}));
            throw new Error(errorData.message || 'Failed to fetch procedures');
        }
        
        const procedures = await response.json();
        console.log('Loaded procedures:', procedures);
        
        const select = document.getElementById('procedureSelect');
        select.innerHTML = '<option value="">Виберіть процедуру</option>';

        if (!procedures || procedures.length === 0) {
            select.innerHTML += '<option value="" disabled>Процедури не знайдені</option>';
            showAlert('Процедури не знайдені в базі даних', 'warning');
            return;
        }

        procedures.forEach(proc => {
            const args = proc.arguments || '';
            select.innerHTML += `<option value="${proc.procedure_name}" data-args="${args}">${proc.procedure_name}(${args})</option>`;
        });

        select.onchange = () => updateProcedureParams();
    } catch (error) {
        console.error('Error loading procedures:', error);
        showAlert(`Помилка завантаження процедур: ${error.message}`);
    }
}

// Parse procedure arguments (handles "IN p_name type" format)
function parseProcedureArgs(argsString) {
    if (!argsString) return [];
    
    // Split by comma, but be careful with nested parentheses
    const args = [];
    let current = '';
    let depth = 0;
    
    for (let i = 0; i < argsString.length; i++) {
        const char = argsString[i];
        if (char === '(') depth++;
        else if (char === ')') depth--;
        else if (char === ',' && depth === 0) {
            if (current.trim()) args.push(current.trim());
            current = '';
            continue;
        }
        current += char;
    }
    if (current.trim()) args.push(current.trim());
    
    return args.map(arg => {
        // Remove "IN" prefix if present
        arg = arg.replace(/^\s*IN\s+/i, '');
        
        // Extract parameter name (first word after IN)
        const parts = arg.trim().split(/\s+/);
        const paramName = parts[0];
        
        // Determine input type
        const argLower = arg.toLowerCase();
        let inputType = 'text';
        let placeholder = 'Введіть значення';
        
        if (argLower.includes('integer') || argLower.includes('int')) {
            inputType = 'number';
            placeholder = 'Введіть число';
        } else if (argLower.includes('date')) {
            inputType = 'date';
            placeholder = 'Виберіть дату';
        } else if (argLower.includes('boolean') || argLower.includes('bool')) {
            inputType = 'checkbox';
        }
        
        // Check for DEFAULT value
        const hasDefault = argLower.includes('default');
        const isOptional = hasDefault || argLower.includes('null');
        
        return {
            name: paramName,
            fullType: arg,
            inputType: inputType,
            placeholder: placeholder,
            optional: isOptional
        };
    });
}

// Update procedure parameters form
function updateProcedureParams() {
    const select = document.getElementById('procedureSelect');
    const paramsDiv = document.getElementById('procedureParams');
    const selectedOption = select.options[select.selectedIndex];
    
    if (!selectedOption.value) {
        paramsDiv.innerHTML = '';
        return;
    }

    const args = selectedOption.getAttribute('data-args');
    if (!args) {
        paramsDiv.innerHTML = '<p class="text-muted">Процедура не потребує параметрів</p>';
        return;
    }

    const parsedArgs = parseProcedureArgs(args);
    
    if (parsedArgs.length === 0) {
        paramsDiv.innerHTML = '<p class="text-muted">Процедура не потребує параметрів</p>';
        return;
    }
    
    paramsDiv.innerHTML = parsedArgs.map((arg, index) => {
        if (arg.inputType === 'checkbox') {
            return `
                <div class="form-group-modern">
                    <label class="form-label-modern">${arg.name} ${arg.optional ? '<span class="text-muted">(опціонально)</span>' : ''}</label>
                    <div class="form-check">
                        <input class="form-check-input" type="checkbox" id="procedureParam${index}" value="true">
                        <label class="form-check-label" for="procedureParam${index}">
                            ${arg.name}
                        </label>
                    </div>
                </div>
            `;
        } else {
            return `
                <div class="form-group-modern">
                    <label class="form-label-modern">${arg.name} ${arg.optional ? '<span class="text-muted">(опціонально)</span>' : ''}</label>
                    <input type="${arg.inputType}" class="form-input-modern" id="procedureParam${index}" 
                           placeholder="${arg.placeholder}" ${!arg.optional ? 'required' : ''}>
                    <small class="form-text text-muted">${arg.fullType}</small>
                </div>
            `;
        }
    }).join('');
}

// Execute procedure
async function executeProcedure() {
    const select = document.getElementById('procedureSelect');
    const procedureName = select.value;
    const resultDiv = document.getElementById('procedureResult');

    if (!procedureName) {
        showAlert('Виберіть процедуру');
        return;
    }

    resultDiv.innerHTML = '<div class="spinner-border spinner-border-sm text-primary"></div> Виконання...';

    try {
        const args = select.options[select.selectedIndex].getAttribute('data-args');
        const parsedArgs = parseProcedureArgs(args);
        
        const params = parsedArgs.map((arg, index) => {
            const input = document.getElementById(`procedureParam${index}`);
            if (!input) return null;
            
            // Handle different input types
            if (arg.inputType === 'checkbox') {
                return input.checked ? 'true' : 'false';
            } else if (arg.inputType === 'number') {
                const value = input.value;
                return value === '' && arg.optional ? null : parseInt(value) || null;
            } else {
                const value = input.value;
                return value === '' && arg.optional ? null : value;
            }
        });

        const response = await fetch(`${API_BASE_URL}/procedures/${procedureName}`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({ params })
        });
        
        if (!response.ok) {
            const error = await response.json();
            throw new Error(error.message || error.error || 'Помилка виконання процедури');
        }

        const data = await response.json();
        
        // Show success message in alert (visible across all sections)
        showAlert(`<strong>Успіх!</strong> ${data.message}`, 'success');
        
        // Also show in result div
        resultDiv.innerHTML = `
            <div class="alert alert-success">
                <strong>Успіх!</strong> ${data.message}
                ${data.executed_in ? `<br><small>Виконано в базі: ${data.executed_in}</small>` : ''}
            </div>
        `;
        
        // Refresh data if procedure modifies data
        const refreshProcedures = ['add', 'insert', 'update', 'issue', 'loan'];
        if (refreshProcedures.some(keyword => procedureName.toLowerCase().includes(keyword))) {
            // If we're viewing book details, refresh that book
            const bookDetailsSection = document.getElementById('bookDetailsSection');
            if (bookDetailsSection && bookDetailsSection.style.display !== 'none') {
                // Try to get book ID from procedure parameters (for issue_book_loan, first param is book_id)
                if (procedureName.toLowerCase().includes('issue') || procedureName.toLowerCase().includes('loan')) {
                    const bookId = params[0]; // First parameter is usually book_id
                    if (bookId) {
                        setTimeout(() => {
                            showBookDetails(bookId);
                            showAlert(`<strong>Успіх!</strong> ${data.message}`, 'success');
                        }, 500);
                        return;
                    }
                }
            }
            
            // Otherwise refresh books list
            setTimeout(() => {
                showBooks();
                // Keep success message visible
                setTimeout(() => {
                    showAlert(`<strong>Успіх!</strong> ${data.message}`, 'success');
                }, 100);
            }, 1000);
        }
    } catch (error) {
        resultDiv.innerHTML = `
            <div class="alert alert-danger">
                <strong>Помилка:</strong> ${error.message}
            </div>
        `;
    }
}

// Show database structure
async function showDatabase() {
    hideAllSections();
    document.getElementById('databaseSection').style.display = 'block';
    setActiveNavItem(document.querySelector('.nav-item[onclick*="showDatabase"]'));
    updatePageTitle('База даних');

    const dbStructure = document.getElementById('databaseStructure');
    dbStructure.innerHTML = '<div class="loading"><div class="spinner-border text-primary" role="status"></div></div>';

    try {
        const response = await fetch(`${API_BASE_URL}/database/structure`);
        if (!response.ok) throw new Error('Failed to fetch database structure');
        
        const data = await response.json();
        
        let html = '';
        
        // Tables
        if (data.tables && data.tables.length > 0) {
            html += '<div class="card-modern mb-3"><div class="card-header-modern"><h5><i class="fas fa-table"></i> Таблиці</h5></div><div class="card-body-modern">';
            data.tables.forEach(table => {
                html += `<h6 class="mt-3">${table.table_name}</h6><table class="table-modern"><thead><tr><th>Колонка</th><th>Тип</th><th>Nullable</th></tr></thead><tbody>`;
                table.columns.forEach(col => {
                    html += `<tr><td>${col.column_name}</td><td>${col.data_type}</td><td>${col.is_nullable === 'YES' ? 'Так' : 'Ні'}</td></tr>`;
                });
                html += '</tbody></table>';
            });
            html += '</div></div>';
        }
        
        // Procedures
        if (data.procedures && data.procedures.length > 0) {
            html += '<div class="card-modern mb-3"><div class="card-header-modern"><h5><i class="fas fa-cogs"></i> Процедури</h5></div><div class="card-body-modern"><ul>';
            data.procedures.forEach(proc => {
                html += `<li><strong>${proc.procedure_name}</strong>(${proc.arguments || ''})</li>`;
            });
            html += '</ul></div></div>';
        }
        
        // Functions
        if (data.functions && data.functions.length > 0) {
            html += '<div class="card-modern mb-3"><div class="card-header-modern"><h5><i class="fas fa-function"></i> Функції</h5></div><div class="card-body-modern"><ul>';
            data.functions.forEach(func => {
                html += `<li><strong>${func.function_name}</strong>(${func.arguments || ''}) - <span class="badge bg-primary">${func.type}</span></li>`;
            });
            html += '</ul></div></div>';
        }
        
        dbStructure.innerHTML = html || '<p class="text-muted">Дані не знайдені</p>';
    } catch (error) {
        showAlert(`Помилка завантаження структури: ${error.message}`);
        dbStructure.innerHTML = '<p class="text-danger">Помилка завантаження даних</p>';
    }
}

// Show add book form
function showAddBookForm() {
    const modal = new bootstrap.Modal(document.getElementById('addBookModal'));
    modal.show();
}

// Submit add book form
async function submitAddBook() {
    const form = document.getElementById('addBookForm');
    if (!form.checkValidity()) {
        form.reportValidity();
        return;
    }

    const bookData = {
        title: document.getElementById('bookTitle').value,
        author_id: parseInt(document.getElementById('authorId').value),
        publisher_id: parseInt(document.getElementById('publisherId').value),
        department_id: parseInt(document.getElementById('departmentId').value),
        publication_year: parseInt(document.getElementById('publicationYear').value)
    };

    // Try to find add_book procedure or similar
    try {
        const response = await fetch(`${API_BASE_URL}/procedures/add_book`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                params: [
                    bookData.title,
                    bookData.author_id,
                    bookData.publisher_id,
                    bookData.department_id,
                    bookData.publication_year
                ]
            })
        });

        if (!response.ok) {
            const error = await response.json();
            throw new Error(error.message || 'Помилка додавання книги');
        }

        const modal = bootstrap.Modal.getInstance(document.getElementById('addBookModal'));
        modal.hide();
        form.reset();
        showAlert('Книгу успішно додано!', 'success');
        showBooks();
    } catch (error) {
        showAlert(`Помилка: ${error.message}`);
    }
}

// Initialize on page load
document.addEventListener('DOMContentLoaded', () => {
    initTheme();
    // Show books by default (as in original)
    showBooks();
});
