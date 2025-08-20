document.getElementById('loginForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    
    const username = document.getElementById('username').value;
    const password = document.getElementById('password').value;
    const submitBtn = e.target.querySelector('button[type="submit"]');
    const originalBtnText = submitBtn.textContent;
    
    clearMessages();
    showLoading('Authenticating with Wikibase...');
    submitBtn.disabled = true;
    submitBtn.textContent = 'Logging in...';
    
    try {
        const response = await fetch('/auth/login', {
            method: 'POST',
            credentials: 'same-origin',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({ username, password })
        });
        
        const data = await response.json();
        
        if (response.ok && data.success) {
            showSuccess('Login successful! Redirecting...');
            console.log('Login successful, redirecting to /');
            setTimeout(() => {
                window.location.replace('/');
            }, 500);
        } else {
            hideLoading();
            if (response.status === 401) {
                showError(data.details || data.error || 'Invalid username or password. Please check your Wikibase credentials.');
            } else if (response.status === 500) {
                showError('Unable to connect to Wikibase. Please try again later.');
            } else {
                showError(data.error || 'Login failed. Please try again.');
            }
            submitBtn.disabled = false;
            submitBtn.textContent = originalBtnText;
        }
    } catch (error) {
        hideLoading();
        console.error('Login error:', error);
        showError('Network error. Unable to connect to the server. Please check your connection and try again.');
        submitBtn.disabled = false;
        submitBtn.textContent = originalBtnText;
    }
});

function showError(message) {
    clearMessages();
    const errorDiv = document.createElement('div');
    errorDiv.className = 'error-message';
    errorDiv.innerHTML = `
        <span class="message-icon">✕</span>
        <span>${message}</span>
    `;
    
    const form = document.getElementById('loginForm');
    form.parentNode.insertBefore(errorDiv, form);
}

function showSuccess(message) {
    clearMessages();
    const successDiv = document.createElement('div');
    successDiv.className = 'success-message';
    successDiv.innerHTML = `
        <span class="message-icon">✓</span>
        <span>${message}</span>
    `;
    
    const form = document.getElementById('loginForm');
    form.parentNode.insertBefore(successDiv, form);
}

function showLoading(message) {
    clearMessages();
    const loadingDiv = document.createElement('div');
    loadingDiv.className = 'loading-message';
    loadingDiv.innerHTML = `
        <div class="spinner"></div>
        <span>${message}</span>
    `;
    
    const form = document.getElementById('loginForm');
    form.parentNode.insertBefore(loadingDiv, form);
}

function hideLoading() {
    const loading = document.querySelector('.loading-message');
    if (loading) {
        loading.remove();
    }
}

function clearMessages() {
    const messages = document.querySelectorAll('.error-message, .success-message, .loading-message');
    messages.forEach(msg => msg.remove());
}

// Show connection status on page load
document.addEventListener('DOMContentLoaded', async () => {
    try {
        const response = await fetch('/auth/check');
        if (!response.ok) {
            showError('Server connection issue. Please refresh the page.');
        }
    } catch (error) {
        showError('Unable to connect to server. Please check if the server is running.');
    }
});