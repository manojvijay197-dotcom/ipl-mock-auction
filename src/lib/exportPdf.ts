import { jsPDF } from 'jspdf';
import type { RoomStateSnapshot, SquadMember } from '@shared/types';
import { formatINR } from '@shared/money';

/**
 * Generates and downloads a clean, multi-page Final Squad PDF report
 * containing auction overview metrics and all 10 franchise squads.
 */
export function downloadFinalSquadPdf(
  snapshot: RoomStateSnapshot,
  squadsByFranchise: Record<string, SquadMember[]>
): void {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 40;
  let y = 48;

  const ensureSpace = (needed: number) => {
    if (y + needed > pageHeight - 40) {
      doc.addPage();
      y = 48;
    }
  };

  // Championship Header Banner
  doc.setFillColor(6, 11, 25);
  doc.rect(0, 0, pageWidth, 88, 'F');
  doc.setTextColor(212, 175, 55);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(20);
  doc.text('IPL AUCTION ARENA', margin, 36);
  doc.setTextColor(241, 245, 249);
  doc.setFontSize(11);
  doc.text(
    `${snapshot.season.name} Official Final Squads Report  |  Room ${snapshot.roomCode}`,
    margin,
    56
  );
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(148, 163, 184);
  doc.text(`Generated ${new Date().toLocaleString()}`, margin, 72);

  y = 112;

  // Overview Summary Metrics
  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.text('Auction Overview', margin, y);
  y += 18;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  const summaryLines = [
    `Players Sold: ${snapshot.stats.soldCount}   |   Players Unsold: ${snapshot.stats.unsoldCount}   |   Total Pool: ${snapshot.stats.totalPool}`,
    `Total Auction Spend: ${formatINR(snapshot.stats.totalSpentPaise)}   |   Average Price: ${formatINR(snapshot.stats.averageSoldPricePaise)}`,
    snapshot.stats.highestSale
      ? `Highest Purchase: ${snapshot.stats.highestSale.playerName} (${snapshot.stats.highestSale.franchiseId}) — ${formatINR(snapshot.stats.highestSale.amountPaise)}`
      : 'Highest Purchase: N/A',
  ];
  for (const line of summaryLines) {
    doc.text(line, margin, y);
    y += 15;
  }
  y += 12;

  // Franchise Squad Sections
  for (const team of snapshot.teams) {
    const members = squadsByFranchise[team.franchiseId] || [];
    ensureSpace(100);

    // Team Header Bar
    doc.setFillColor(16, 26, 51);
    doc.rect(margin, y - 14, pageWidth - margin * 2, 26, 'F');
    doc.setTextColor(245, 200, 76);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.text(`${team.franchise.code} — ${team.franchise.name}`, margin + 10, y + 3);
    doc.setTextColor(226, 232, 240);
    doc.setFontSize(9);
    doc.text(
      `Squad: ${team.totalSquadCount}/${team.maxSquadSize}  |  Ovs: ${team.totalOverseasCount}/${team.maxOverseas}  |  Spent: ${formatINR(team.spentPaise)}  |  Rem: ${formatINR(team.remainingPursePaise)}`,
      pageWidth - margin - 10,
      y + 3,
      { align: 'right' }
    );
    y += 22;

    // Column Header
    doc.setTextColor(100, 116, 139);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.text('Player', margin + 6, y);
    doc.text('Role', margin + 185, y);
    doc.text('Type', margin + 325, y);
    doc.text('Status', margin + 390, y);
    doc.text('Price', pageWidth - margin - 6, y, { align: 'right' });
    y += 12;

    doc.setFont('helvetica', 'normal');
    doc.setTextColor(30, 41, 59);
    doc.setFontSize(8.5);

    for (const m of members) {
      ensureSpace(16);
      doc.text(m.playerName.slice(0, 30), margin + 6, y);
      doc.text(m.role.slice(0, 24), margin + 185, y);
      doc.text(m.overseasStatus === 1 ? 'Overseas' : 'Indian', margin + 325, y);
      doc.text(m.acquisitionType === 'RETAINED' ? (m.isTraded ? 'Retained (T)' : 'Retained') : 'Bought', margin + 390, y);
      doc.text(
        m.acquisitionType === 'RETAINED' ? 'Retained' : formatINR(m.purchasePricePaise),
        pageWidth - margin - 6,
        y,
        { align: 'right' }
      );
      y += 13;
    }

    y += 16;
  }

  doc.save(`IPL-Auction-Arena-${snapshot.roomCode}-Final-Squads.pdf`);
}
