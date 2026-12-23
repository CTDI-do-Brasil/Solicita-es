import { User, PurchaseRequest, AppVersionRelease, VersionReviewer, InvoiceAttachment, ApproverAbsenceConfig, ProjectItem } from '../types';

const API_BASE = '/api';

async function apiFetch(
  path: string,
  init: RequestInit = {},
  options: { notifyOn401?: boolean } = {}
): Promise<Response> {
  const { notifyOn401 = true } = options;
  const method = (init.method || 'GET').toUpperCase();
  const res = await fetch(`${API_BASE}${path}`, {
    ...init,
    credentials: 'include',
    cache: method === 'GET' ? 'no-store' : init.cache,
  });

  if (res.status === 401 && notifyOn401 && typeof window !== 'undefined') {
    window.dispatchEvent(new Event('nexus-auth-expired'));
  }

  return res;
}

export const api = {
  // Autenticação e Sessão
  async login(
    email: string,
    password: string
  ): Promise<{ ok: boolean; user?: User; error?: string; networkError?: boolean }> {
    try {
      const res = await apiFetch(
        '/auth/login',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email, password }),
        },
        { notifyOn401: false }
      );
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        return {
          ok: false,
          error: data?.error || 'E-mail ou senha incorretos.',
        };
      }
      return { ok: true, user: data?.user };
    } catch {
      return {
        ok: false,
        networkError: true,
        error: 'Não foi possível conectar ao servidor de autenticação.',
      };
    }
  },

  async logout(): Promise<boolean> {
    try {
      const res = await apiFetch('/auth/logout', { method: 'POST' }, { notifyOn401: false });
      return res.ok;
    } catch {
      return false;
    }
  },

  async getMe(): Promise<{ ok: boolean; user?: User; unauthorized?: boolean; networkError?: boolean }> {
    try {
      const res = await apiFetch('/auth/me', {}, { notifyOn401: false });
      if (res.status === 401) {
        return { ok: false, unauthorized: true };
      }
      if (!res.ok) {
        return { ok: false };
      }
      const data = await res.json().catch(() => null);
      return data?.user ? { ok: true, user: data.user } : { ok: false, unauthorized: true };
    } catch {
      return { ok: false, networkError: true };
    }
  },

  async verifyPassword(
    password: string
  ): Promise<{ valid: boolean; error?: string; networkError?: boolean }> {
    try {
      const res = await apiFetch(
        '/auth/verify-password',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ password }),
        },
        { notifyOn401: false }
      );
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        return {
          valid: false,
          error: data?.error || 'Senha incorreta. Informe a mesma senha usada no seu login.',
        };
      }
      return { valid: Boolean(data?.valid) };
    } catch {
      return {
        valid: false,
        networkError: true,
        error: 'Falha de comunicação com o servidor ao validar senha.',
      };
    }
  },

  // Verificação de saúde e conexão com PostgreSQL
  async checkHealth(): Promise<{ status: string; database: 'connected' | 'disconnected' }> {
    try {
      const res = await apiFetch('/health', {}, { notifyOn401: false });
      if (!res.ok) return { status: 'error', database: 'disconnected' };
      return await res.json();
    } catch {
      return { status: 'offline', database: 'disconnected' };
    }
  },

  // Usuários
  async getUsers(): Promise<User[] | null> {
    try {
      const res = await apiFetch('/users');
      if (!res.ok) return null;
      return await res.json();
    } catch {
      return null;
    }
  },

  async saveUser(user: User): Promise<User | null> {
    try {
      const res = await apiFetch('/users', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(user),
      });
      if (!res.ok) return null;
      return await res.json();
    } catch {
      return null;
    }
  },

  async updateUser(user: User): Promise<User | null> {
    try {
      const res = await apiFetch(`/users/${encodeURIComponent(user.id)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(user),
      });
      if (!res.ok) return null;
      return await res.json();
    } catch {
      return null;
    }
  },

  async deleteUser(userId: string, email?: string): Promise<boolean> {
    try {
      const query = email ? `?email=${encodeURIComponent(email)}` : '';
      const res = await apiFetch(`/users/${encodeURIComponent(userId)}${query}`, { method: 'DELETE' });
      return res.ok;
    } catch {
      return false;
    }
  },

  async updateUserPassword(
    userId: string,
    newPassword: string,
    currentPassword?: string
  ): Promise<{ success: boolean; error?: string; networkError?: boolean }> {
    try {
      const res = await apiFetch(
        `/users/${encodeURIComponent(userId)}/password`,
        {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ currentPassword, newPassword }),
        },
        { notifyOn401: false }
      );
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        return { success: false, error: data?.error || 'Erro ao atualizar senha no servidor.' };
      }
      return { success: true };
    } catch (err: any) {
      return {
        success: false,
        networkError: true,
        error: err?.message || 'Falha na comunicação com o servidor.',
      };
    }
  },

  // Solicitações de Compra
  async getRequests(): Promise<PurchaseRequest[] | null> {
    try {
      const res = await apiFetch('/requests');
      if (!res.ok) return null;
      return await res.json();
    } catch {
      return null;
    }
  },

  async createRequest(request: PurchaseRequest): Promise<PurchaseRequest | null> {
    try {
      const res = await apiFetch('/requests', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(request),
      });
      if (!res.ok) return null;
      return await res.json();
    } catch {
      return null;
    }
  },

  async createRequestWithStatus(
    request: PurchaseRequest
  ): Promise<{ ok: boolean; data?: PurchaseRequest; error?: string; networkError?: boolean }> {
    try {
      const res = await apiFetch('/requests', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(request),
      });
      if (!res.ok) {
        let errMsg = `Erro HTTP ${res.status} ao criar solicitação no servidor.`;
        try {
          const errJson = await res.json();
          if (errJson?.error) errMsg = errJson.error;
        } catch {}
        return { ok: false, error: errMsg };
      }
      const data = await res.json();
      return { ok: true, data };
    } catch (err: any) {
      return {
        ok: false,
        networkError: true,
        error: err?.message || 'Falha de comunicação com o servidor.',
      };
    }
  },

  async updateRequest(request: PurchaseRequest): Promise<PurchaseRequest | null> {
    try {
      const res = await apiFetch(`/requests/${encodeURIComponent(request.id)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(request),
      });
      if (!res.ok) return null;
      return await res.json();
    } catch {
      return null;
    }
  },

  async updateRequestWithStatus(
    request: PurchaseRequest
  ): Promise<{ ok: boolean; data?: PurchaseRequest; error?: string; networkError?: boolean }> {
    try {
      const res = await apiFetch(`/requests/${encodeURIComponent(request.id)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(request),
      });
      if (!res.ok) {
        let errMsg = `Erro HTTP ${res.status} ao salvar no servidor.`;
        try {
          const errJson = await res.json();
          if (errJson?.error) errMsg = errJson.error;
        } catch {}
        return { ok: false, error: errMsg };
      }
      const data = await res.json();
      return { ok: true, data };
    } catch (err: any) {
      return {
        ok: false,
        networkError: true,
        error: err?.message || 'Falha de comunicação com o servidor.',
      };
    }
  },

  async deleteRequest(requestId: string): Promise<boolean> {
    try {
      const res = await apiFetch(`/requests/${encodeURIComponent(requestId)}`, { method: 'DELETE' });
      return res.ok;
    } catch {
      return false;
    }
  },

  async clearAllRequests(): Promise<boolean> {
    try {
      const res = await apiFetch('/requests', { method: 'DELETE' });
      return res.ok;
    } catch {
      return false;
    }
  },

  // Upload de Notas Fiscais no MinIO
  async uploadInvoices(requestId: string, files: File[], uploadedBy: string): Promise<InvoiceAttachment[]> {
    const formData = new FormData();
    formData.append('uploadedBy', uploadedBy);
    files.forEach(f => formData.append('files', f));

    const res = await apiFetch(`/requests/${encodeURIComponent(requestId)}/invoices`, {
      method: 'POST',
      body: formData,
    });

    if (!res.ok) {
      const errData = await res.json().catch(() => null);
      throw new Error(errData?.error || 'Falha ao enviar arquivo(s) da nota fiscal.');
    }
    const data = await res.json();
    return data.invoices || [];
  },

  async deleteInvoice(requestId: string, invoiceId: string, key?: string): Promise<boolean> {
    try {
      const res = await apiFetch(
        `/requests/${encodeURIComponent(requestId)}/invoices/${encodeURIComponent(invoiceId)}`,
        {
          method: 'DELETE',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ key }),
        }
      );
      return res.ok;
    } catch {
      return false;
    }
  },

  // Versões e Revisores
  async getVersions(): Promise<AppVersionRelease[] | null> {
    try {
      const res = await apiFetch('/versions');
      if (!res.ok) return null;
      return await res.json();
    } catch {
      return null;
    }
  },

  async saveVersion(version: AppVersionRelease): Promise<AppVersionRelease | null> {
    try {
      const res = await apiFetch('/versions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(version),
      });
      if (!res.ok) return null;
      return await res.json();
    } catch {
      return null;
    }
  },

  async getReviewers(): Promise<VersionReviewer[] | null> {
    try {
      const res = await apiFetch('/versions/reviewers');
      if (!res.ok) return null;
      return await res.json();
    } catch {
      return null;
    }
  },

  // Configuração de Ausência Automática dos Aprovadores (DEV)
  async getApproverSettings(): Promise<ApproverAbsenceConfig | null> {
    try {
      const res = await apiFetch('/approver-settings');
      if (!res.ok) return null;
      return await res.json();
    } catch {
      return null;
    }
  },

  async saveApproverSettings(settings: ApproverAbsenceConfig): Promise<ApproverAbsenceConfig | null> {
    try {
      const res = await apiFetch('/approver-settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(settings),
      });
      if (!res.ok) return null;
      return await res.json();
    } catch {
      return null;
    }
  },

  // Projetos / Operações Destino (DEV)
  async getProjects(): Promise<ProjectItem[] | null> {
    try {
      const res = await apiFetch('/projects');
      if (!res.ok) return null;
      return await res.json();
    } catch {
      return null;
    }
  },

  async createProject(project: Partial<ProjectItem>): Promise<{ ok: boolean; project?: ProjectItem; error?: string }> {
    try {
      const res = await apiFetch('/projects', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(project),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        return { ok: false, error: data?.error || 'Erro ao criar projeto/operação.' };
      }
      return { ok: true, project: data };
    } catch {
      return { ok: false };
    }
  },

  async updateProject(id: string, updates: Partial<ProjectItem>): Promise<{ ok: boolean; project?: ProjectItem; error?: string }> {
    try {
      const res = await apiFetch(`/projects/${encodeURIComponent(id)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(updates),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        return { ok: false, error: data?.error || 'Erro ao atualizar projeto/operação.' };
      }
      return { ok: true, project: data };
    } catch {
      return { ok: false };
    }
  },

  async deleteProject(id: string): Promise<{ ok: boolean; error?: string }> {
    try {
      const res = await apiFetch(`/projects/${encodeURIComponent(id)}`, {
        method: 'DELETE',
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        return { ok: false, error: data?.error || 'Erro ao excluir projeto/operação.' };
      }
      return { ok: true };
    } catch {
      return { ok: false };
    }
  },
};
