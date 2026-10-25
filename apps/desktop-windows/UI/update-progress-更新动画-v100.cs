using System.Drawing;
using System.Windows.Forms;

namespace Codex2M.Desktop {
    public sealed class UpdateProgress : Form {
        public UpdateProgress(string message) {
            Text = "Codex2M · 更新";
            Font = new Font("Microsoft YaHei UI",10F);
            BackColor = Color.FromArgb(247,249,252);
            ClientSize = new Size(410,125);
            FormBorderStyle = FormBorderStyle.FixedDialog;
            StartPosition = FormStartPosition.CenterParent;
            ControlBox = false; ShowInTaskbar = false;
            Controls.Add(new Label { Text = message, AutoSize = true, Location = new Point(24,24), ForeColor = Color.FromArgb(37,50,61) });
            Controls.Add(new ProgressBar { Style = ProgressBarStyle.Marquee, MarqueeAnimationSpeed = 25, Location = new Point(24,65), Size = new Size(362,12), AccessibleName = message });
        }
        protected override void OnFormClosing(FormClosingEventArgs e) {
            if (e.CloseReason == CloseReason.UserClosing) e.Cancel = true;
            base.OnFormClosing(e);
        }
    }
}
