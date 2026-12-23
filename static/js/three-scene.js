(function () {
    'use strict';

    var root = document.documentElement;

    function initScene() {
        var canvas = document.getElementById('neural-canvas');
        if (!canvas) return;

        // Honour head capability probe and reduced-motion preference so low-power
        // or reduced-motion browsers don't spin a hidden WebGL render loop.
        if (root.dataset.webgl === 'off' || root.dataset.motion === 'reduced' || root.dataset.motion === 'off') {
            return;
        }
        if (typeof window.THREE === 'undefined') {
            root.dataset.webgl = 'off';
            return;
        }

        try {
            var THREE = window.THREE;
            var scene = new THREE.Scene();
            scene.fog = new THREE.FogExp2(0x050505, 0.04);

            var camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 1, 1000);
            camera.position.set(0, 15, 30);
            camera.lookAt(0, 0, 0);

            var renderer = new THREE.WebGLRenderer({
                canvas: canvas,
                alpha: true,
                antialias: false,
                powerPreference: 'high-performance'
            });
            renderer.setSize(window.innerWidth, window.innerHeight);
            renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));

            var waveGroup = new THREE.Group();
            scene.add(waveGroup);

            var compact = window.innerWidth < 900;
            var SEPARATION = compact ? 1.85 : 1.75;
            var AMOUNTX = compact ? 16 : 22;
            var AMOUNTY = compact ? 16 : 22;
            var numParticles = AMOUNTX * AMOUNTY;

            var geometry = new THREE.BufferGeometry();
            var positions = new Float32Array(numParticles * 3);
            var colors = new Float32Array(numParticles * 3);

            var colorSilver = new THREE.Color(0x94a3b8);
            var colorCyan = new THREE.Color(0x62e6e8);
            var colorGold = new THREE.Color(0xd6ae68);

            var idx = 0;
            for (var ix = 0; ix < AMOUNTX; ix++) {
                for (var iy = 0; iy < AMOUNTY; iy++) {
                    positions[idx * 3] = ix * SEPARATION - ((AMOUNTX * SEPARATION) / 2);
                    positions[idx * 3 + 1] = 0;
                    positions[idx * 3 + 2] = iy * SEPARATION - ((AMOUNTY * SEPARATION) / 2) - 10;

                    var r = Math.random();
                    var c = r > 0.85 ? colorGold : colorSilver.clone().lerp(colorCyan, r * 0.55);
                    colors[idx * 3] = c.r;
                    colors[idx * 3 + 1] = c.g;
                    colors[idx * 3 + 2] = c.b;
                    idx++;
                }
            }

            geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
            geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));

            var texCanvas = document.createElement('canvas');
            texCanvas.width = 32;
            texCanvas.height = 32;
            var ctx = texCanvas.getContext('2d');
            var gradient = ctx.createRadialGradient(16, 16, 0, 16, 16, 16);
            gradient.addColorStop(0, 'rgba(255,255,255,1)');
            gradient.addColorStop(0.25, 'rgba(255,255,255,0.75)');
            gradient.addColorStop(0.55, 'rgba(255,255,255,0.18)');
            gradient.addColorStop(1, 'rgba(0,0,0,0)');
            ctx.fillStyle = gradient;
            ctx.fillRect(0, 0, 32, 32);

            var material = new THREE.PointsMaterial({
                size: compact ? 0.72 : 0.62,
                vertexColors: true,
                transparent: true,
                opacity: 0.68,
                map: new THREE.CanvasTexture(texCanvas),
                depthWrite: false,
                blending: THREE.AdditiveBlending
            });

            var particles = new THREE.Points(geometry, material);
            waveGroup.add(particles);

            // Normalized pointer state (-1..1) with a single passive listener.
            var mouseX = 0;
            var mouseY = 0;
            var targetMouseX = 0;
            var targetMouseY = 0;

            document.addEventListener('mousemove', function (event) {
                targetMouseX = (event.clientX / window.innerWidth) * 2 - 1;
                targetMouseY = -(event.clientY / window.innerHeight) * 2 + 1;
            }, { passive: true });

            var count = 0;
            var frameTick = 0;
            var rafId = null;

            function animate() {
                if (document.hidden) {
                    rafId = null;
                    return;
                }
                rafId = window.requestAnimationFrame(animate);
                frameTick++;
                // Half-rate ambient update while scrolled down to prioritize UI & chart smoothness.
                if (window.scrollY > window.innerHeight * 0.9 && (frameTick & 1)) {
                    return;
                }

                count += 0.04;
                mouseX += (targetMouseX - mouseX) * 0.06;
                mouseY += (targetMouseY - mouseY) * 0.06;

                var posArr = particles.geometry.attributes.position.array;
                var ptrX = mouseX * 14;
                var ptrY = -mouseY * 14;

                var p = 0;
                for (var x = 0; x < AMOUNTX; x++) {
                    var xCoord = (x - AMOUNTX / 2) * SEPARATION;
                    var sinX = Math.sin((x + count) * 0.32) * 1.85;
                    for (var y = 0; y < AMOUNTY; y++) {
                        var waveY = sinX + Math.sin((y + count) * 0.48) * 1.85;
                        var dx = xCoord - ptrX;
                        var dy = (y - AMOUNTY / 2) * SEPARATION - ptrY;
                        var distSq = dx * dx + dy * dy;
                        if (distSq < 196) {
                            waveY -= (14 - Math.sqrt(distSq)) * 0.42;
                        }
                        posArr[p * 3 + 1] = waveY;
                        p++;
                    }
                }

                particles.geometry.attributes.position.needsUpdate = true;
                camera.position.x += (mouseX * 2.2 - camera.position.x) * 0.04;
                camera.position.y += (-mouseY * 1.4 + 15 - camera.position.y) * 0.04;
                camera.lookAt(scene.position);
                renderer.render(scene, camera);
            }

            document.addEventListener('visibilitychange', function () {
                if (!document.hidden && rafId === null) {
                    rafId = window.requestAnimationFrame(animate);
                }
            });

            window.addEventListener('resize', function () {
                camera.aspect = window.innerWidth / window.innerHeight;
                camera.updateProjectionMatrix();
                renderer.setSize(window.innerWidth, window.innerHeight);
            }, { passive: true });

            animate();
        } catch (err) {
            root.dataset.webgl = 'off';
        }
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', initScene, { once: true });
    } else {
        initScene();
    }
})();
