# Poultry Master — Plataforma Web de Monitoramento Avícola

Desenvolva uma aplicação web full-stack para o **Poultry Master**, projeto de monitoramento de granjas avícolas utilizando visão computacional e inteligência artificial.

**Repositório de referência:** https://github.com/tuchanski/poultry-master

Antes de implementar, analise o README, a estrutura e os códigos existentes no repositório. Respeite o escopo e o pipeline atual, preserve o código existente e adapte a integração ao formato real dos resultados dos modelos.

## 1. Stack tecnológica

- Frontend: React, TypeScript e Vite.
- Backend: Node.js, Express e TypeScript.
- Estilização: Tailwind CSS.
- Ícones: Lucide React.
- Gráficos: Recharts.
- Persistência: SQLite.
- Comunicação: API REST.

Mantenha a arquitetura simples, modular e organizada. Evite abstrações desnecessárias e overengineering. Organize frontend e backend em diretórios próprios.

## 2. Identidade visual e design

A interface deve ser extremamente bem trabalhada, com foco prioritário em UI, UX e usabilidade. Utilize uma estética **neobrutalista contemporânea**, combinando um painel de controle industrial com um produto tecnológico moderno.

- Bordas pretas bem definidas e sombras sólidas deslocadas.
- Fundo off-white ou creme (`#F5F3E8`).
- Verde-limão como cor primária (`#BDF550`).
- Bordas e textos em preto (`#171717`).
- Verde para aves saudáveis (`#22C55E`), amarelo para potencialmente doentes (`#FACC15`) e vermelho para potencialmente mortas (`#EF4444`).
- Tipografia moderna, forte e expressiva; fonte monoespaçada para métricas e identificadores.
- Cards com personalidade visual, sem excesso de arredondamento.
- Microinterações discretas, contraste, hierarquia visual e espaçamento consistente.
- Layout responsivo, priorizando desktop.

Evite dashboards administrativos genéricos, gradientes excessivos, glassmorphism, elementos decorativos desnecessários e textos de preenchimento. Não dependa apenas de cores para comunicar classificações: utilize também rótulos e ícones.

## 3. Dashboard principal

Crie um painel central de monitoramento contendo:

- Total de aves detectadas na análise mais recente.
- Quantidade e percentual de aves saudáveis, potencialmente doentes e potencialmente mortas.
- Confiança média das classificações.
- Data e horário da última análise.
- Gráfico de evolução histórica das detecções.
- Distribuição das classificações.
- Ocorrências que necessitam de verificação humana.

Utilize uma composição equilibrada e métricas facilmente interpretáveis pelo operador da granja.

## 4. Visualizador de visão computacional

Esta é a funcionalidade central da aplicação e deve receber especial atenção visual. Crie um visualizador interativo de imagens da granja, inspirado em interfaces profissionais de monitoramento e visão computacional.

Sobre a imagem, apresente bounding boxes ou máscaras de segmentação, conforme os dados disponíveis, identificadores individuais das detecções, classificação, confiança e cores correspondentes às classes.

Implemente uma **HUD neobrutalista interativa**, contendo informações sobre a análise, legenda e controles de visualização.

Permita ao usuário:

- Aplicar zoom e movimentar a imagem.
- Ativar ou desativar anotações.
- Filtrar detecções por classificação.
- Comparar a imagem original com a imagem anotada.
- Selecionar individualmente uma ave.
- Visualizar o recorte da ave selecionada.
- Consultar informações e confiança da classificação.

Mantenha as anotações alinhadas à imagem durante zoom, redimensionamento e movimentação. Priorize a imagem como elemento principal da tela, sem comprometer sua legibilidade com os controles.

## 5. Nova análise

Implemente uma interface para envio de imagens da granja:

- Upload por seleção de arquivo ou drag and drop.
- Pré-visualização e validação da imagem.
- Indicador de processamento.
- Apresentação dos resultados.
- Armazenamento no histórico.

Represente visualmente as etapas do pipeline, conforme a implementação existente:

1. Recebimento da imagem.
2. Detecção ou segmentação das aves.
3. Contagem das instâncias.
4. Extração individual das regiões detectadas.
5. Classificação.
6. Geração de métricas.
7. Finalização da análise.

Não apresente progresso fictício como se fosse progresso real da inferência.

## 6. Histórico de análises

Crie uma página dedicada às análises anteriores, com miniatura da imagem, data e horário, total de aves detectadas, distribuição das classificações, possíveis ocorrências de mortalidade e acesso aos detalhes.

Inclua filtros por período, classificação e presença de possíveis ocorrências de mortalidade.

Não trate detecções de imagens diferentes como animais únicos enquanto não houver rastreamento individual validado.

## 7. Central de ocorrências

Crie uma interface dedicada às aves classificadas como potencialmente mortas, permitindo que o operador priorize verificações.

Cada ocorrência deve apresentar recorte da ave, imagem de origem, data e horário, confiança e status da verificação.

Permita marcar uma ocorrência como:

- Aguardando verificação.
- Mortalidade confirmada.
- Falso positivo.

Diferencie claramente uma previsão do modelo de uma confirmação humana.

## 8. Relatórios

Implemente uma página de relatórios com indicadores consolidados, gráficos históricos, distribuição das classificações, ocorrências verificadas, falsos positivos e exportação CSV. Identifique métricas agregadas como contagens de detecções, não de animais únicos.

## 9. Backend e integração com inteligência artificial

O backend Node.js deve gerenciar análises, imagens, métricas, ocorrências e comunicação com o pipeline de visão computacional.

Prepare uma camada de integração independente para os modelos de IA, utilizando o serviço Python existente, caso disponível, ou permitindo sua conexão futura.

Caso os modelos ainda não estejam disponíveis para execução, implemente um modo de demonstração com resultados simulados e coerentes, explicitamente identificados como demonstrativos e com a mesma estrutura esperada dos resultados reais. Não apresente dados simulados como inferências reais.

Não reimplemente os modelos de inteligência artificial em JavaScript. Valide os uploads no backend e configure limites de tamanho e formatos aceitos.

## 10. Navegação

Organize a aplicação nas seguintes páginas:

- Visão geral.
- Nova análise.
- Visualizador.
- Histórico.
- Ocorrências.
- Relatórios.
- Configurações.

Utilize uma sidebar compacta, com ícones, estados ativos claramente identificáveis e a identidade visual do Poultry Master.

## 11. Requisitos de qualidade

- Interface integralmente em português brasileiro.
- Componentes reutilizáveis.
- Feedback visual para todas as ações.
- Estados de carregamento, erro e ausência de dados.
- Acessibilidade e navegação por teclado.
- Backend funcional e integrado ao frontend.
- Persistência real dos registros.
- Botões e controles funcionais, sem elementos meramente ilustrativos.
- Código limpo e de fácil manutenção.
- README com instruções de instalação, configuração e execução.

Não implemente autenticação complexa, microsserviços ou rastreamento em tempo real sem necessidade. Não altere o escopo científico do projeto.

## 12. Resultado esperado

Entregue uma aplicação funcional, visualmente marcante e pronta para demonstração acadêmica, combinando agricultura de precisão, visão computacional e design neobrutalista.

Priorize a qualidade visual, a experiência do usuário e a funcionalidade do visualizador de imagens com a HUD interativa. Não entregue apenas um protótipo estático: implemente efetivamente a aplicação e suas funcionalidades.

Tenha liberdade criativa nas decisões de design, respeitando a identidade visual e o contexto do projeto. Ao finalizar, execute as verificações disponíveis de build e funcionamento, documente como iniciar a aplicação e informe quaisquer limitações ou funcionalidades simuladas.
