import { registerLicense } from '@syncfusion/ej2-base';
import './main.css';
import './shell.css';
import { initTheme } from './theme';
import { App } from './App';
const licenseKey = import.meta.env.VITE_SYNCFUSION_LICENSE_KEY || import.meta.env.SYNCFUSION_LICENSE_KEY;
if (licenseKey) registerLicense(licenseKey);
initTheme();
App(document.getElementById('root'));
