import { useState, type FormEvent } from 'react';
import { Modal } from './Modal';
import { register, login, ApiError } from '../api';
import { saveAuth } from '../auth';
import type { AuthInfo } from '../auth';

interface AuthModalProps {
  onClose: () => void;
  onLogin: (info: AuthInfo) => void;
}

type Mode = 'login' | 'register';

export function AuthModal({ onClose, onLogin }: AuthModalProps) {
  const [mode, setMode] = useState<Mode>('login');
  const [username, setUsername] = useState('');
  const [account, setAccount] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState('');

  function reset() {
    setUsername('');
    setAccount('');
    setPassword('');
    setConfirmPassword('');
    setMessage('');
  }

  function switchMode(next: Mode) {
    setMode(next);
    reset();
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    setMessage('');

    if (mode === 'register') {
      if (username.trim().length === 0) return setMessage('请输入用户名称。');
      if (password !== confirmPassword) return setMessage('两次输入的密码不一致。');
      if (password.length < 6) return setMessage('密码至少需要 6 位。');
    }
    if (account.trim().length === 0) return setMessage('请输入账号。');
    if (password.length === 0) return setMessage('请输入密码。');

    setLoading(true);
    try {
      const result = mode === 'register'
        ? await register({ username: username.trim(), account: account.trim(), password })
        : await login({ account: account.trim(), password });
      saveAuth(result);
      onLogin(result);
      onClose();
    } catch (err) {
      setMessage(err instanceof ApiError ? err.message : '操作失败，请稍后重试。');
    } finally {
      setLoading(false);
    }
  }

  return (
    <Modal
      title={mode === 'login' ? '登录到云端' : '注册云端账号'}
      description={mode === 'login'
        ? '登录后，点击「立即同步」合并本机和云端记录。'
        : '注册后，点击「立即同步」将本机记录保存到云端。'}
      onClose={onClose}
    >
      <form onSubmit={submit} className="auth-form">
        {mode === 'register' && (
          <label className="field">
            <span>用户名称</span>
            <input
              type="text"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="例如：张三"
              autoFocus
              required
            />
          </label>
        )}

        <label className="field">
          <span>登录账号</span>
          <input
            type="text"
            value={account}
            onChange={(e) => setAccount(e.target.value)}
            placeholder="例如：zhangsan"
            autoFocus={mode === 'login'}
            required
          />
        </label>

        <label className="field">
          <span>密码</span>
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder={mode === 'register' ? '至少 6 位' : '请输入密码'}
            required
          />
        </label>

        {mode === 'register' && (
          <label className="field">
            <span>确认密码</span>
            <input
              type="password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="再次输入密码"
              required
            />
          </label>
        )}

        {message && <p className="form-error" role="alert">{message}</p>}

        <div className="modal-actions">
          <button type="button" className="button secondary" onClick={onClose}>取消</button>
          <button type="submit" className="button primary" disabled={loading}>
            {loading ? '请稍候…' : (mode === 'login' ? '登录' : '注册')}
          </button>
        </div>

        <p className="auth-switch">
          {mode === 'login' ? '还没有账号？' : '已有账号？'}
          <button
            type="button"
            className="link-button"
            onClick={() => switchMode(mode === 'login' ? 'register' : 'login')}
          >
            {mode === 'login' ? '立即注册' : '直接登录'}
          </button>
        </p>
      </form>
    </Modal>
  );
}
