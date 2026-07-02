// SCREEN: القصة — غبران
import { NAV_NEXT_ONLY } from "./_shared.js";
import { showScreen } from "../router.js";

export const storyScreen = {
  template: `
  <div id="screen-story" class="screen">
    <div class="game-frame game-frame--story">
      <div class="story-layout">
        <p class="story-text" dir="rtl">
          مرحبًا بكم أيها المتحدون في مدينة عٌبار الأسطورية.<br>
          نتيجة لخطيئتكم، ستخوضون الآن تحدي عُبار.<br>
          ومن يُتقن لسان غبار ولغتها السحرية العربية، سينجو من مصيرها.<br><br>
          وها أنا <strong>عٌبران</strong>، حارس هذه المدينة،<br>
          أقسمكم إلى فريقين بين<br>
          <strong>اللهيب</strong>، وكثبان الرمل<br>
          🔥 &nbsp; 🏜️<br><br>
          فاللهيب يهلك بعجلته،<br>
          وكثبان الرمل تبتلع بصبرها.
        </p>
      </div>
      ${NAV_NEXT_ONLY("story-next")}
    </div>
  </div>`,

  init() {
    document.getElementById("story-next").addEventListener("click", () => {
      showScreen("screen-name");
    });
  },
};
