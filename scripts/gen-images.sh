#!/bin/bash
# TicketHive Track A — event cover images (ZW + ZA seed events)
cd /home/z/my-project/public/events
gen() { z-ai image -p "$2" -o "./$1.png" -s 1344x768 && echo "OK $1" || echo "FAIL $1"; }
gen harare-praise-night "Massive African gospel choir worship night on grand arena stage, hands raised in praise, warm golden stage lights, purple haze, joyful packed crowd, cinematic wide concert photography, high quality, detailed"
gen bulawayo-comedy-sessions "Intimate stand-up comedy club stage in Zimbabwe, single vintage microphone under warm amber spotlight, dark brick wall backdrop, deep red curtain, empty wooden stool, cinematic, high quality"
gen jacaranda-music-festival "Outdoor music festival in Harare at dusk, main stage framed by blooming purple jacaranda trees, golden sunset sky, crowd silhouettes with raised hands, confetti in the air, cinematic, high quality"
gen amapiano-heights-joburg "Amapiano street party in Johannesburg at night, DJ on illuminated stage, neon amber and violet lights, energetic dancing crowd, city skyline behind, cinematic, high quality"
gen cape-town-jazz-collective "Moody jazz club in Cape Town South Africa, saxophonist playing under a single warm amber spotlight, smoky haze, dark wood interior, cinematic close-up, high quality"
gen daisies-countdown-festival "Open-air festival main stage decorated with white and yellow daisy flowers, golden hour light, Table Mountain silhouette in background, huge joyful crowd with flags, cinematic, high quality"
gen harare-afrobeat-nights "Live afrobeat band performing on stage in Harare, brass section shining, vibrant performers, warm gold and orange stage lighting, packed dancing crowd, cinematic, high quality"
gen soweto-comedy-nights "Comedy club night in Soweto Johannesburg, glowing warm neon sign, spotlight on microphone stand, deep maroon velvet curtain, playful vibrant atmosphere, cinematic, high quality"
echo "DONE"
