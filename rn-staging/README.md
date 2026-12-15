# Macros + Preço — Expo / React Native

Versão móvel do diário alimentar, preparada para iOS e Android com Expo.

## Começar

1. Instale Node.js LTS e, nesta pasta, rode `npm install`.
2. Opcional: copie `.env.example` para `.env` e informe a URL pública do endpoint atual em `EXPO_PUBLIC_API_URL`.
3. Rode `npx expo start` e leia o QR code com o Expo Go no iPhone.

Sem endpoint configurado, o diário funciona e fica salvo localmente no aparelho. Com endpoint, tenta carregar e sincronizar o estado compartilhado pelo `/api/cloud-data` existente. Esse endpoint não deve ser exposto sem a proteção de acesso já configurada no site.

## Recursos

- Diário por data, navegação entre dias e metas de calorias e macros.
- Refeições, alimentos de exemplo, cadastro de alimentos e adição rápida.
- Registro de porções, macros, custo estimado e exclusão de itens.
- Receitas com ingredientes escolhidos no catálogo.
- Persistência local com AsyncStorage e sincronização compatível com a API atual.

Para builds nativos e distribuição, use `npx expo prebuild` / EAS Build depois de validar o projeto no Expo Go.
