import { createApp } from 'vue';
import '@fontsource-variable/inter';
import 'bootstrap/dist/css/bootstrap.min.css';
import '@tabler/icons-webfont/dist/tabler-icons.min.css';
import './styles/inspinia.css';
import App from './App.vue';
import { router } from './router.js';
import { initStore, state } from './stores/app.js';

async function bootstrap() {
  await initStore();
  const app = createApp(App);
  app.use(router);
  app.config.errorHandler = (error, instance, info) => {
    console.error('Error no controlado en la aplicación:', error, info);
  };
  app.mount('#app');
  if (state.loadingError) {
    console.error(state.loadingError);
  }
}

bootstrap();
