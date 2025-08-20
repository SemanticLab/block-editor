let currentPath = '';
let currentFile = null;
let hasUnsavedChanges = false;
let isLoading = false;
let allFiles = [];  // Store all files for filtering
let allFolders = [];  // Store all folders for filtering
let fileToRename = null;  // Store file being renamed

document.addEventListener('DOMContentLoaded', () => {
    checkServerConnection();
    loadFiles('');
    setupEventListeners();
});

function setupEventListeners() {
    // Real-time filter as user types
    const filterInput = document.getElementById('filterInput');
    filterInput.addEventListener('input', (e) => {
        applyFilter(e.target.value);
    });
    
    // Clear filter button
    document.getElementById('clearFilterBtn').addEventListener('click', () => {
        filterInput.value = '';
        applyFilter('');
    });
    
    document.getElementById('saveBtn').addEventListener('click', saveFile);
    document.getElementById('deleteBtn').addEventListener('click', deleteFile);
    document.getElementById('logoutBtn').addEventListener('click', logout);
    
    // New file functionality
    document.getElementById('newFileBtn').addEventListener('click', showNewFileModal);
    document.getElementById('createFileBtn').addEventListener('click', createNewFile);
    document.getElementById('cancelNewFileBtn').addEventListener('click', hideNewFileModal);
    
    // Refresh button
    document.getElementById('refreshBtn').addEventListener('click', () => {
        refreshFileList();
    });
    
    // Rename functionality
    document.getElementById('confirmRenameBtn').addEventListener('click', confirmRename);
    document.getElementById('cancelRenameBtn').addEventListener('click', hideRenameModal);
    
    // Modal keyboard shortcuts
    document.getElementById('newFileName').addEventListener('keypress', (e) => {
        if (e.key === 'Enter') createNewFile();
        if (e.key === 'Escape') hideNewFileModal();
    });
    
    document.getElementById('renameInput').addEventListener('keypress', (e) => {
        if (e.key === 'Enter') confirmRename();
        if (e.key === 'Escape') hideRenameModal();
    });
    
    document.getElementById('fileEditor').addEventListener('input', () => {
        hasUnsavedChanges = true;
        document.getElementById('saveBtn').disabled = false;
    });
}

async function loadFiles(prefix) {
    if (isLoading) return;
    isLoading = true;
    
    const browser = document.getElementById('fileBrowser');
    browser.innerHTML = '<div class="loading">Loading files...</div>';
    
    try {
        const response = await fetch(`/api/s3/list?prefix=${encodeURIComponent(prefix)}`);
        const data = await response.json();
        
        if (response.ok) {
            currentPath = prefix;
            // Store all files and folders for filtering
            allFiles = data.files || [];
            allFolders = data.folders || [];
            updateBreadcrumb(prefix);
            displayFiles(data);
            // Clear filter when loading new directory
            const filterInput = document.getElementById('filterInput');
            if (filterInput) {
                filterInput.value = '';
            }
            showStatusIndicator('connected', 'Connected to S3');
        } else {
            browser.innerHTML = '<div class="empty-state">Failed to load files</div>';
            showNotification(`Failed to load files: ${data.error || 'Unknown error'}`, 'error');
            showStatusIndicator('error', 'S3 connection error');
        }
    } catch (error) {
        browser.innerHTML = '<div class="empty-state">Unable to connect to server</div>';
        showNotification('Network error. Check your connection and AWS credentials.', 'error');
        showStatusIndicator('error', 'Connection failed');
    } finally {
        isLoading = false;
    }
}

function updateBreadcrumb(path) {
    const breadcrumb = document.getElementById('breadcrumb');
    breadcrumb.innerHTML = '';
    
    // Always start with texts/ as the root
    const textsItem = createBreadcrumbItem('texts', '');
    breadcrumb.appendChild(textsItem);
    
    if (path) {
        const parts = path.split('/').filter(p => p);
        let currentPath = '';
        
        parts.forEach((part, index) => {
            currentPath += part + '/';
            const item = createBreadcrumbItem(part, currentPath);
            breadcrumb.appendChild(item);
        });
    }
}

function createBreadcrumbItem(name, path) {
    const span = document.createElement('span');
    span.className = 'breadcrumb-item';
    span.textContent = name;
    span.dataset.path = path;
    span.addEventListener('click', () => loadFiles(path));
    return span;
}

function displayFiles(data) {
    const browser = document.getElementById('fileBrowser');
    browser.innerHTML = '';
    
    if (data.folders.length === 0 && data.files.length === 0) {
        browser.innerHTML = '<div class="empty-state">No files or folders</div>';
        return;
    }
    
    data.folders.forEach(folder => {
        const item = createFolderItem(folder);
        browser.appendChild(item);
    });
    
    data.files.forEach(file => {
        const item = createFileItem(file);
        browser.appendChild(item);
    });
}

function createFolderItem(folder) {
    const div = document.createElement('div');
    div.className = 'folder-item';
    div.innerHTML = `
        <div class="file-info">
            <div class="file-name">${folder.name}</div>
        </div>
    `;
    div.addEventListener('click', () => loadFiles(folder.path));
    return div;
}

function createFileItem(file) {
    const div = document.createElement('div');
    div.className = 'file-item';
    div.innerHTML = `
        <div class="file-info">
            <div class="file-name">${file.name}</div>
            <div class="file-size">${formatFileSize(file.size)}</div>
        </div>
        <div class="file-item-actions">
            <button class="file-action-btn rename-btn" title="Rename">✎</button>
        </div>
    `;
    
    // Add click handler for file selection (excluding action buttons)
    div.addEventListener('click', (e) => {
        if (!e.target.closest('.file-item-actions')) {
            selectFile(file, div);
        }
    });
    
    // Add rename button handler
    const renameBtn = div.querySelector('.rename-btn');
    renameBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        showRenameModal(file);
    });
    
    return div;
}

async function selectFile(file, element) {
    if (hasUnsavedChanges && !confirm('You have unsaved changes. Continue without saving?')) {
        return;
    }
    
    document.querySelectorAll('.file-item').forEach(item => {
        item.classList.remove('selected');
    });
    element.classList.add('selected');
    
    const editor = document.getElementById('fileEditor');
    const currentFileEl = document.getElementById('currentFile');
    
    currentFileEl.innerHTML = `${file.name} <span class="inline-spinner"></span>`;
    editor.value = 'Loading file content...';
    editor.disabled = true;
    
    try {
        const response = await fetch(`/api/s3/file?key=${encodeURIComponent(file.path)}`);
        const data = await response.json();
        
        if (response.ok) {
            currentFile = file.path;
            currentFileEl.textContent = file.name;
            editor.value = data.content;
            editor.disabled = false;
            document.getElementById('saveBtn').disabled = true;
            document.getElementById('deleteBtn').disabled = false;
            hasUnsavedChanges = false;
            showNotification(`Loaded: ${file.name}`, 'success');
        } else {
            currentFileEl.textContent = 'No file selected';
            editor.value = '';
            showNotification(`Failed to load file: ${data.error || 'Unknown error'}`, 'error');
        }
    } catch (error) {
        currentFileEl.textContent = 'No file selected';
        editor.value = '';
        editor.disabled = true;
        showNotification('Network error. Unable to load file.', 'error');
    }
}

async function saveFile() {
    if (!currentFile) return;
    
    const content = document.getElementById('fileEditor').value;
    const saveBtn = document.getElementById('saveBtn');
    const originalText = saveBtn.textContent;
    
    saveBtn.disabled = true;
    saveBtn.innerHTML = 'Saving... <span class="inline-spinner"></span>';
    
    try {
        const response = await fetch('/api/s3/file', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                key: currentFile,
                content: content
            })
        });
        
        const data = await response.json();
        
        if (response.ok) {
            hasUnsavedChanges = false;
            saveBtn.disabled = true;
            saveBtn.textContent = originalText;
            showNotification('File saved successfully to S3', 'success');
        } else {
            saveBtn.disabled = false;
            saveBtn.textContent = originalText;
            showNotification(`Failed to save: ${data.error || 'Unknown error'}`, 'error');
        }
    } catch (error) {
        saveBtn.disabled = false;
        saveBtn.textContent = originalText;
        showNotification('Network error. Unable to save file.', 'error');
    }
}

async function deleteFile() {
    if (!currentFile) return;
    
    if (!confirm(`Are you sure you want to delete ${currentFile}?`)) {
        return;
    }
    
    const deleteBtn = document.getElementById('deleteBtn');
    const originalText = deleteBtn.textContent;
    
    deleteBtn.disabled = true;
    deleteBtn.innerHTML = 'Deleting... <span class="inline-spinner"></span>';
    
    try {
        const response = await fetch(`/api/s3/file?key=${encodeURIComponent(currentFile)}`, {
            method: 'DELETE'
        });
        
        const data = await response.json();
        
        if (response.ok) {
            currentFile = null;
            document.getElementById('currentFile').textContent = 'No file selected';
            document.getElementById('fileEditor').value = '';
            document.getElementById('fileEditor').disabled = true;
            document.getElementById('saveBtn').disabled = true;
            deleteBtn.disabled = true;
            deleteBtn.textContent = originalText;
            hasUnsavedChanges = false;
            loadFiles(currentPath);
            showNotification('File deleted from S3', 'success');
        } else {
            deleteBtn.disabled = false;
            deleteBtn.textContent = originalText;
            showNotification(`Failed to delete: ${data.error || 'Unknown error'}`, 'error');
        }
    } catch (error) {
        deleteBtn.disabled = false;
        deleteBtn.textContent = originalText;
        showNotification('Network error. Unable to delete file.', 'error');
    }
}

function applyFilter(filterTerm) {
    const lowerFilter = filterTerm.toLowerCase().trim();
    const clearBtn = document.getElementById('clearFilterBtn');
    
    if (!lowerFilter) {
        // No filter - show all files and folders
        displayFiles({ folders: allFolders, files: allFiles });
        clearBtn.style.display = 'none';
        return;
    }
    
    // Show clear button when filter is active
    clearBtn.style.display = 'block';
    
    // Filter folders and files based on the filter term
    const filteredFolders = allFolders.filter(folder => 
        folder.name.toLowerCase().includes(lowerFilter)
    );
    
    const filteredFiles = allFiles.filter(file => 
        file.name.toLowerCase().includes(lowerFilter)
    );
    
    // Display filtered results
    displayFiles({ folders: filteredFolders, files: filteredFiles });
    
    // Show filter status
    const browser = document.getElementById('fileBrowser');
    if (filteredFolders.length === 0 && filteredFiles.length === 0) {
        browser.innerHTML = `<div class="empty-state">No items match "${filterTerm}"</div>`;
    } else {
        // Add a visual indicator showing filter is active
        const filterIndicator = document.createElement('div');
        filterIndicator.className = 'filter-indicator';
        filterIndicator.innerHTML = `Showing ${filteredFolders.length + filteredFiles.length} items matching "${filterTerm}"`;
        filterIndicator.style.cssText = 'padding: 0.5rem 1rem; background: #f5f5f5; color: #666; font-size: 0.85rem; border-bottom: 1px solid #e0e0e0;';
        browser.insertBefore(filterIndicator, browser.firstChild);
    }
}

async function logout() {
    const logoutBtn = document.getElementById('logoutBtn');
    const originalText = logoutBtn.textContent;
    
    logoutBtn.disabled = true;
    logoutBtn.innerHTML = 'Logging out... <span class="inline-spinner"></span>';
    
    try {
        const response = await fetch('/auth/logout', {
            method: 'POST'
        });
        
        if (response.ok) {
            showNotification('Logged out successfully', 'success');
            setTimeout(() => {
                window.location.href = '/login';
            }, 500);
        } else {
            logoutBtn.disabled = false;
            logoutBtn.textContent = originalText;
            showNotification('Logout failed. Please try again.', 'error');
        }
    } catch (error) {
        logoutBtn.disabled = false;
        logoutBtn.textContent = originalText;
        showNotification('Network error. Unable to logout.', 'error');
    }
}

function formatFileSize(bytes) {
    if (bytes === 0) return '0 Bytes';
    const k = 1024;
    const sizes = ['Bytes', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return Math.round(bytes / Math.pow(k, i) * 100) / 100 + ' ' + sizes[i];
}

function showNotification(message, type) {
    const notification = document.createElement('div');
    notification.className = `notification ${type}`;
    
    const icon = type === 'error' ? '✕' : type === 'success' ? '✓' : '•';
    notification.innerHTML = `
        <span style="margin-right: 0.5rem; font-weight: bold;">${icon}</span>
        <span>${message}</span>
    `;
    
    notification.style.cssText = `
        position: fixed;
        top: 20px;
        right: 20px;
        padding: 1rem 1.5rem;
        background: ${type === 'error' ? '#1a1a1a' : type === 'success' ? '#333333' : '#666666'};
        color: white;
        border-radius: 2px;
        z-index: 1000;
        display: flex;
        align-items: center;
        animation: slideIn 0.3s ease-out;
        box-shadow: 0 4px 12px rgba(0,0,0,0.15);
        border: 1px solid ${type === 'error' ? '#000000' : type === 'success' ? '#1a1a1a' : '#4a4a4a'};
    `;
    
    document.body.appendChild(notification);
    
    setTimeout(() => {
        notification.style.animation = 'slideOut 0.3s ease-out';
        setTimeout(() => notification.remove(), 300);
    }, 4000);
}

function showStatusIndicator(status, message) {
    let indicator = document.getElementById('connectionStatus');
    if (!indicator) {
        indicator = document.createElement('div');
        indicator.id = 'connectionStatus';
        indicator.style.cssText = `
            position: fixed;
            bottom: 20px;
            left: 20px;
            z-index: 100;
        `;
        document.body.appendChild(indicator);
    }
    
    indicator.className = `status-indicator ${status}`;
    indicator.innerHTML = `
        <span class="status-dot ${status}"></span>
        <span>${message}</span>
    `;
    
    if (status === 'connected') {
        setTimeout(() => {
            indicator.style.opacity = '0';
            setTimeout(() => indicator.style.opacity = '1', 300);
        }, 3000);
    }
}

async function checkServerConnection() {
    try {
        const response = await fetch('/auth/check', {
            credentials: 'same-origin'
        });
        const data = await response.json();
        
        if (response.ok && data.authenticated) {
            showStatusIndicator('connected', 'Connected');
        } else {
            showStatusIndicator('error', 'Authentication required');
        }
    } catch (error) {
        showStatusIndicator('error', 'Server offline');
        showNotification('Unable to connect to server. Please check if the server is running.', 'error');
    }
}

// Refresh file list function
async function refreshFileList() {
    const refreshBtn = document.getElementById('refreshBtn');
    const originalHTML = refreshBtn.innerHTML;
    
    refreshBtn.disabled = true;
    refreshBtn.innerHTML = '⟳ Refreshing...';
    
    try {
        await loadFiles(currentPath);
        showNotification('File list refreshed', 'success');
    } catch (error) {
        showNotification('Failed to refresh file list', 'error');
    } finally {
        refreshBtn.disabled = false;
        refreshBtn.innerHTML = originalHTML;
    }
}

// New file modal functions
function showNewFileModal() {
    document.getElementById('newFileModal').style.display = 'flex';
    document.getElementById('newFileName').focus();
}

function hideNewFileModal() {
    document.getElementById('newFileModal').style.display = 'none';
    document.getElementById('newFileName').value = '';
}

async function createNewFile() {
    const fileName = document.getElementById('newFileName').value.trim();
    
    if (!fileName) {
        showNotification('Please enter a file name', 'error');
        return;
    }
    
    const createBtn = document.getElementById('createFileBtn');
    const originalText = createBtn.textContent;
    
    createBtn.disabled = true;
    createBtn.innerHTML = 'Creating... <span class="inline-spinner"></span>';
    
    try {
        const response = await fetch('/api/s3/create', {
            method: 'POST',
            credentials: 'same-origin',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                fileName: fileName,
                currentPath: currentPath
            })
        });
        
        const data = await response.json();
        
        if (response.ok && data.success) {
            hideNewFileModal();
            showNotification(`File "${data.fileName}" created successfully`, 'success');
            await loadFiles(currentPath); // Refresh the file list
        } else {
            showNotification(data.error || 'Failed to create file', 'error');
        }
    } catch (error) {
        showNotification('Network error. Unable to create file.', 'error');
    } finally {
        createBtn.disabled = false;
        createBtn.textContent = originalText;
    }
}

// Rename file modal functions
function showRenameModal(file) {
    fileToRename = file;
    const input = document.getElementById('renameInput');
    
    // Pre-fill with current name (without .txt extension if present)
    const baseName = file.name.replace(/\.txt$/i, '');
    input.value = baseName;
    
    document.getElementById('renameModal').style.display = 'flex';
    input.focus();
    input.select();
}

function hideRenameModal() {
    document.getElementById('renameModal').style.display = 'none';
    document.getElementById('renameInput').value = '';
    fileToRename = null;
}

async function confirmRename() {
    if (!fileToRename) return;
    
    const newName = document.getElementById('renameInput').value.trim();
    
    if (!newName) {
        showNotification('Please enter a new name', 'error');
        return;
    }
    
    if (newName === fileToRename.name.replace(/\.txt$/i, '')) {
        hideRenameModal();
        return; // No change
    }
    
    const renameBtn = document.getElementById('confirmRenameBtn');
    const originalText = renameBtn.textContent;
    
    renameBtn.disabled = true;
    renameBtn.innerHTML = 'Renaming... <span class="inline-spinner"></span>';
    
    try {
        const response = await fetch('/api/s3/rename', {
            method: 'POST',
            credentials: 'same-origin',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                oldKey: fileToRename.path,
                newName: newName,
                currentPath: currentPath
            })
        });
        
        const data = await response.json();
        console.log("data is",data)
        console.log("response.ok",response.ok)

        if (response.ok && data.success) {

            showNotification(`File renamed to "${data.newName}"`, 'success');

            
            // If the renamed file was currently open, update the editor
            if (currentFile === fileToRename.path) {
                currentFile = data.newPath;
                document.getElementById('currentFile').textContent = data.newName;
            }
            
            // Refresh the file list
            await loadFiles(currentPath);
            hideRenameModal();

            
        } else {
            showNotification(data.error || 'Failed to rename file', 'error');
        }
    } catch (error) {
        console.log("Error details:", error);
        showNotification('Network error. Unable to rename file.', 'error');
    } finally {
        renameBtn.disabled = false;
        renameBtn.textContent = originalText;
    }
}

// Add slide out animation to the page styles
const style = document.createElement('style');
style.textContent = `
    @keyframes slideOut {
        from {
            opacity: 1;
            transform: translateX(0);
        }
        to {
            opacity: 0;
            transform: translateX(20px);
        }
    }
`;
document.head.appendChild(style);