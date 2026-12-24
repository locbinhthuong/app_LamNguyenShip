import { Capacitor } from '@capacitor/core';
import { NativeAudio } from '@capacitor-community/native-audio';
// Hack AudioContext Global
let customerAudioCtx = null;
let pricePingBuffer = null;
const initCustomerAudio = async () => {
    if (Capacitor.isNativePlatform()) {
        try {
            await NativeAudio.preload({
                assetId: 'ting_ting',
                assetPath: 'thongbaogiatienkhachhang.mp3',
                audioChannelNum: 1,
                isUrl: false
            });
        } catch(e) {
            console.log('NativeAudio preload error:', e);
        }
    } else {
        try {
            if (!customerAudioCtx) {
                const AudioContext = window.AudioContext || window.webkitAudioContext;
                if (!AudioContext) return;
                customerAudioCtx = new AudioContext();

                fetch('/thongbaogiatienkhachhang.mp3').then(res => res.arrayBuffer()).then(arr => customerAudioCtx.decodeAudioData(arr)).then(buf => pricePingBuffer = buf);
            }
            if (customerAudioCtx.state === 'suspended') customerAudioCtx.resume();
        } catch(e){}
    }
};

if (!Capacitor.isNativePlatform()) {
    window.addEventListener('click', initCustomerAudio, { once: true });
    window.addEventListener('touchstart', initCustomerAudio, { once: true });
} else {
    initCustomerAudio();
}

export const playCustomerPing = () => {
    try {
        if (typeof navigator !== 'undefined' && navigator.vibrate && navigator.userActivation?.hasBeenActive) {
            navigator.vibrate([200, 100, 200]); // Rung máy (Mobile) hỗ trợ fallback cho loa
        }

        if (Capacitor.isNativePlatform()) {
            NativeAudio.play({ assetId: 'ting_ting' }).catch(e => console.log('NativeAudio play blocked:', e));
        } else {
            if (customerAudioCtx && pricePingBuffer) {
                if (customerAudioCtx.state === 'suspended') customerAudioCtx.resume();
                const source = customerAudioCtx.createBufferSource();
                source.buffer = pricePingBuffer;
                source.connect(customerAudioCtx.destination);
                source.start(0);
            } else {
                // Chuông Fallback
                new Audio('/thongbaogiatienkhachhang.mp3').play().catch(e => console.log('Autoplay blocked'));
            }
        }
    } catch(err) {}
};


const events=new Set();
export function claimCustomerAlert(id){if(!id)return true;const key=(localStorage.getItem('customerToken')||'guest')+':'+id;if(events.has(key))return false;events.add(key);if(events.size>500)events.delete(events.values().next().value);return true}
