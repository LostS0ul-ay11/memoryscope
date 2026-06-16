# MemoryScope 🧠⚡

> Monitor de memória em tempo real para celular, tablet e PC — direto no navegador.

![MemoryScope Banner](https://img.shields.io/badge/MemoryScope-v1.0.0-6366f1?style=for-the-badge&logo=data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCAyNCAyNCI+PHBhdGggZmlsbD0id2hpdGUiIGQ9Ik0xMiAyQTEwIDEwIDAgMCAwIDIgMTJhMTAgMTAgMCAwIDAgMTAgMTAgMTAgMTAgMCAwIDAgMTAtMTBBMTAgMTAgMCAwIDAgMTIgMnoiLz48L3N2Zz4=)

## ✨ Funcionalidades

### 📊 Dashboard
- **Gauges animados** de RAM e Armazenamento em tempo real
- **Percentuais ao vivo** de uso de memória
- **Mini cards** com: Heap JS, conexão, bateria, localStorage, cookies
- **Alertas visuais** quando a memória está crítica

### 🧹 Limpeza
- Limpar **Cache do Navegador** (Service Worker / Cache API)
- Limpar **LocalStorage** com métricas de espaço liberado
- Limpar **SessionStorage**
- **Otimizar RAM** (sugestão de Garbage Collection)
- **Limpar Tudo** com um clique + relatório de espaço liberado

### 📈 Histórico
- Gráficos de linha dos últimos N segundos:
  - Uso de RAM (%)
  - Heap JS (MB)
  - Armazenamento (%)
- **Exportar dados** em JSON
- Limpar histórico

### 📱 Informações do Dispositivo
- Tipo de dispositivo (celular/tablet/desktop)
- Sistema operacional, navegador, núcleos de CPU
- Resolução de tela, idioma, fuso horário
- Tipo de conexão e velocidade estimada
- Suporte a touch screen

### ⚙️ Configurações
- Intervalo de atualização (0,5s a 10s)
- Alertas de memória baixa com limite personalizável
- Tema **Escuro** e **Claro**
- Quantidade de pontos nos gráficos
- Efeitos sonoros
- Redução de animações (acessibilidade)
- Alto contraste (acessibilidade)

## 🌐 APIs utilizadas

| API | Função |
|-----|--------|
| `performance.memory` | Heap JS (Chrome/Edge) |
| `navigator.storage.estimate()` | Cota e uso de armazenamento |
| `navigator.deviceMemory` | RAM total do dispositivo |
| `navigator.connection` | Tipo e velocidade de rede |
| `navigator.getBattery()` | Nível de bateria |
| `Cache API / caches` | Limpeza de cache de serviço |
| `localStorage / sessionStorage` | Dados locais + limpeza |

## 🚀 Como usar

1. Abra `index.html` no navegador (sem necessidade de servidor)
2. Ou sirva com qualquer servidor HTTP simples

```bash
# Com Python
python -m http.server 8080

# Com Node.js (npx)
npx serve .
```

## ⌨️ Atalhos de Teclado

| Atalho | Ação |
|--------|------|
| `Alt + 1` | Dashboard |
| `Alt + 2` | Limpeza |
| `Alt + 3` | Histórico |
| `Alt + 4` | Dispositivo |
| `Alt + 5` | Configurações |

## 🧩 Estrutura do projeto

```
memoryscope/
├── index.html        # Estrutura principal
├── css/
│   └── style.css     # Estilos (dark/light, animações, responsivo)
├── js/
│   └── app.js        # Lógica completa (métricas, UI, eventos)
└── README.md
```

## 📋 Compatibilidade

| Navegador | RAM Heap | Storage | Bateria |
|-----------|----------|---------|---------|
| Chrome/Edge | ✅ | ✅ | ✅ |
| Firefox | ⚠️ Parcial | ✅ | ✅ |
| Safari | ⚠️ Parcial | ✅ | ⚠️ |
| Mobile Chrome | ✅ | ✅ | ✅ |

> **Nota:** Para melhor experiência de monitoramento de RAM, use Chrome ou Edge.

## 🎨 Design

- Glassmorphism com backdrop blur
- Tema escuro e claro
- Gradientes animados
- Micro-animações premium
- 100% responsivo (mobile first)
- Acessível (ARIA labels, focus visible, alto contraste)

---

Made with ❤️ · MemoryScope v1.0.0
