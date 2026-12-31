document.addEventListener('DOMContentLoaded', () => {
    const copilotOrb = document.getElementById('copilot-orb');
    const copilotWindow = document.getElementById('copilot-window');
    const copilotClose = document.getElementById('copilot-close');
    const copilotNewChat = document.getElementById('copilot-new-chat');
    const copilotInput = document.getElementById('copilot-input');
    const copilotSend = document.getElementById('copilot-send');
    const copilotBody = document.getElementById('copilot-body');
    const typingIndicator = document.getElementById('copilot-typing');
    const statusText = document.getElementById('copilot-status-text');
    const statusDot = copilotWindow ? copilotWindow.querySelector('.copilot-status-dot') : null;

    if (!copilotOrb || !copilotWindow || !copilotInput || !copilotSend || !copilotBody) return;

    let chatHistory = [];
    let isOpen = false;
    let isSending = false;

    function fetchStatus() {
        fetch('/api/status')
            .then(r => r.json())
            .then(data => {
                if (!data || data.status !== 'success') return;
                const d = data.data || {};
                const engineLabel = d.engine === 'gemini' ? 'Gemini AI' : 'Offline Mode';
                const parts = [engineLabel];
                if (d.build) parts.push(d.build);
                if (statusText) statusText.textContent = parts.join(' · ');
                var greeting = document.getElementById('copilot-greeting');
                if (greeting) {
                    greeting.textContent = d.llm === 'not_configured'
                        ? 'Offline answers only. A Gemini API key is not configured, so replies come from the portfolio notes on this site.'
                        : 'Ask about projects, skills, or experience. Answers use the portfolio on this site.';
                }
                if (statusDot) {
                    if (d.llm === 'not_configured') {
                        statusDot.style.background = '#f59e0b';
                        statusDot.style.boxShadow = '0 0 8px #f59e0b';
                    } else if (d.llm === 'degraded') {
                        statusDot.style.background = '#f97316';
                        statusDot.style.boxShadow = '0 0 8px #f97316';
                    } else {
                        statusDot.style.background = '';
                        statusDot.style.boxShadow = '';
                    }
                }
            })
            .catch(() => {
                if (statusText) statusText.textContent = 'Online';
            });
    }
    fetchStatus();

    function setOpen(next) {
        isOpen = !!next;
        copilotWindow.classList.toggle('active', isOpen);
        copilotOrb.setAttribute('aria-expanded', String(isOpen));
        copilotWindow.setAttribute('aria-hidden', String(!isOpen));
        if (isOpen) {
            setTimeout(() => copilotInput.focus(), 220);
        } else {
            copilotOrb.focus();
        }
    }

    function toggleChat() {
        setOpen(!isOpen);
    }

    copilotOrb.addEventListener('click', toggleChat);
    if (copilotClose) copilotClose.addEventListener('click', () => setOpen(false));

    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && isOpen) {
            setOpen(false);
        }
    });

    if (copilotNewChat) {
        copilotNewChat.addEventListener('click', () => {
            chatHistory = [];
            const msgs = copilotBody.querySelectorAll('.copilot-msg:not(:first-child)');
            msgs.forEach(m => m.remove());
            const qa = copilotBody.querySelector('.copilot-quick-actions');
            if (qa) qa.style.display = '';
            copilotInput.value = '';
            copilotInput.focus();
        });
    }

    function escapeHtml(str) {
        return String(str)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function safeHref(raw) {
        const cleaned = String(raw || '').replace(/&amp;/g, '&').trim();
        if (/^(https?:\/\/|mailto:|\/)/i.test(cleaned)) {
            return escapeHtml(cleaned);
        }
        return '#';
    }

    // Safe Markdown -> HTML: escape all raw HTML outside code blocks first.
    function parseMarkdown(text) {
        const codeBlocks = [];
        const inlineCode = [];
        const OPEN = '\uE000', CLOSE = '\uE001';

        let src = String(text || '').replace(/```[ \t]*[\w+-]*\n?([\s\S]*?)```/g, (m, code) => {
            const i = codeBlocks.length;
            codeBlocks.push('<div class="copilot-code-wrap"><pre class="copilot-code"><code>' + escapeHtml(code.replace(/\n+$/, '')) + '</code></pre></div>');
            return OPEN + 'B' + i + CLOSE;
        });

        src = src.replace(/`([^`\n]+)`/g, (m, code) => {
            const i = inlineCode.length;
            inlineCode.push('<code class="copilot-inline-code">' + escapeHtml(code) + '</code>');
            return OPEN + 'I' + i + CLOSE;
        });

        // Escape any raw HTML in prose before applying markdown transforms.
        src = escapeHtml(src);

        const lines = src.split('\n');
        let html = '', inList = false, para = [];
        const flushPara = () => { if (para.length) { html += '<p>' + para.join('<br>') + '</p>'; para = []; } };
        const closeList = () => { if (inList) { html += '</ul>'; inList = false; } };
        const blockRe = new RegExp('^\\s*' + OPEN + 'B\\d+' + CLOSE + '\\s*$');

        for (const line of lines) {
            if (blockRe.test(line)) { flushPara(); closeList(); html += line.trim(); continue; }
            const li = line.match(/^\s*[-*]\s+(.*)$/);
            if (li) { flushPara(); if (!inList) { html += '<ul>'; inList = true; } html += '<li>' + li[1] + '</li>'; }
            else if (line.trim() === '') { flushPara(); closeList(); }
            else { closeList(); para.push(line); }
        }
        flushPara(); closeList();

        html = html
            .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
            .replace(/\*([^*]+)\*/g, '<em>$1</em>')
            .replace(/\[([^\]]*?)\]\(([^()\s]+(?:\([^()\s]*\)[^()\s]*)*)\)/g, (_, label, href) => {
                return `<a href="${safeHref(href)}" target="_blank" rel="noopener noreferrer" style="color: var(--accent-cyan); text-decoration: underline;">${label}</a>`;
            });

        html = html.replace(new RegExp(OPEN + 'I(\\d+)' + CLOSE, 'g'), (m, i) => inlineCode[+i]);
        html = html.replace(new RegExp(OPEN + 'B(\\d+)' + CLOSE, 'g'), (m, i) => codeBlocks[+i]);
        return html;
    }

    function handleNavClick(btn) {
        const target = btn.getAttribute('data-target');
        if (!target) return;

        if (window.innerWidth <= 768) {
            setOpen(false);
        }

        const targetEl = document.querySelector(target);
        if (targetEl) {
            const reduced = window.RM && typeof window.RM.reduced === 'function' && window.RM.reduced();
            if (!reduced && typeof TeleportTransition !== 'undefined') {
                TeleportTransition.go(target, window.lenis || null);
            } else if (window.RM && typeof window.RM.scrollTo === 'function') {
                window.RM.scrollTo(targetEl, { offset: window.RM.navOffset ? -window.RM.navOffset() : 0 });
            } else {
                targetEl.scrollIntoView({ behavior: 'smooth' });
            }
            return;
        }

        const ANCHOR_ROUTES = {
            '#about': '/#about',
            '#hero': '/#hero',
            '#machine': '/projects#machine'
        };
        const route = ANCHOR_ROUTES[target] || target.replace('#', '/');
        if (window.RM && typeof window.RM.navigate === 'function') {
            window.RM.navigate(route);
        } else {
            window.location.href = route;
        }
    }

    function attachNavHandlers(container) {
        container.querySelectorAll('.copilot-action[data-action="navigate"]').forEach(btn => {
            btn.addEventListener('click', () => handleNavClick(btn));
        });
    }

    function attachCopyButtons(container) {
        container.querySelectorAll('.copilot-code-wrap').forEach(wrap => {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'copilot-copy-btn';
            btn.textContent = 'Copy';
            btn.addEventListener('click', () => {
                const code = wrap.querySelector('code');
                if (!code || !navigator.clipboard) return;
                navigator.clipboard.writeText(code.textContent).then(() => {
                    btn.textContent = 'Copied';
                    btn.classList.add('copied');
                    setTimeout(() => { btn.textContent = 'Copy'; btn.classList.remove('copied'); }, 1500);
                }).catch(() => {});
            });
            wrap.appendChild(btn);
        });
    }

    function addMessage(role, content) {
        const msgDiv = document.createElement('div');
        msgDiv.className = `copilot-msg ${role}`;

        if (role === 'ai') {
            msgDiv.innerHTML = parseMarkdown(content);
            attachCopyButtons(msgDiv);
        } else {
            msgDiv.textContent = content;
        }

        copilotBody.insertBefore(msgDiv, typingIndicator);
        scrollToBottom();

        if (role === 'ai') {
            attachNavHandlers(msgDiv);
        }
        return msgDiv;
    }

    function scrollToBottom() {
        requestAnimationFrame(() => {
            copilotBody.scrollTop = copilotBody.scrollHeight;
        });
    }

    async function sendMessage(content) {
        const trimmed = String(content || '').trim();
        if (!trimmed || isSending) return;

        isSending = true;
        copilotSend.disabled = true;

        addMessage('user', trimmed);
        chatHistory.push({ role: 'user', content: trimmed });

        copilotInput.value = '';
        if (typingIndicator) typingIndicator.classList.add('active');
        scrollToBottom();

        try {
            const response = await fetch('/api/chat', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ messages: chatHistory })
            });

            const data = await response.json();
            if (typingIndicator) typingIndicator.classList.remove('active');

            if (data.success) {
                const msgDiv = addMessage('ai', data.response);
                chatHistory.push({ role: 'model', content: data.response });

                if (Array.isArray(data.actions) && data.actions.length > 0 && msgDiv) {
                    data.actions.forEach(action => {
                        if (action.type !== 'navigate' || !action.target) return;
                        const btn = document.createElement('button');
                        btn.type = 'button';
                        btn.className = 'copilot-action';
                        btn.setAttribute('data-action', 'navigate');
                        btn.setAttribute('data-target', action.target);
                        btn.textContent = action.label || 'Go';
                        msgDiv.appendChild(document.createElement('br'));
                        msgDiv.appendChild(btn);
                    });
                    attachNavHandlers(msgDiv);
                }
            } else {
                const errText = data.error || data.message || 'Unable to process that right now.';
                addMessage('ai', `*${errText}*`);
            }
        } catch (err) {
            if (typingIndicator) typingIndicator.classList.remove('active');
            addMessage('ai', '*I am having trouble connecting right now. Please try again later.*');
        } finally {
            isSending = false;
            copilotSend.disabled = false;
        }
    }

    copilotSend.addEventListener('click', () => { sendMessage(copilotInput.value); });
    copilotInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') sendMessage(copilotInput.value);
    });

    document.querySelectorAll('.copilot-quick-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            const prompt = btn.getAttribute('data-prompt');
            if (prompt) {
                const qa = document.querySelector('.copilot-quick-actions');
                if (qa) qa.style.display = 'none';
                sendMessage(prompt);
            }
        });
    });

    if (window.visualViewport) {
        visualViewport.addEventListener('resize', () => {
            if (window.innerWidth <= 768 && isOpen) {
                copilotWindow.style.height = visualViewport.innerHeight * 0.7 + 'px';
                scrollToBottom();
            }
        });
        visualViewport.addEventListener('scroll', () => {
            if (window.innerWidth <= 768 && isOpen) {
                copilotWindow.style.bottom = (window.innerHeight - visualViewport.height - visualViewport.offsetTop) + 'px';
            }
        });
    }
});
