# Five experiments for the Uppsala discussion

[Explore the results](https://se3-truck-depot-v2x.logasubramaniyan-rs.workers.dev/hub) · [Download all experiments](../web/public/data/hub.json)

The papers linked below motivate questions. The experiments, operating assumptions and results here are independent modelling choices. Each experiment starts from the original fleet and changes specific conditions. Do not combine their savings. Only the two historical price and irradiance windows come from the cached sources. The other profiles are synthetic.

Run `python -m engine.hub` after installing the engine requirements. It regenerates both weeks and stops on infeasible solves, invalid schedules or nonfinite output. The original exporter still produces the 220 reference runs. All times are local to Uppsala.

## 1. Can a cheaper charging plan create a second peak?

[Research on coordinated charging](https://doi.org/10.1016/j.apenergy.2024.124082) · [Implementation](../engine/hub.py)

External load L excludes the depot. A 520 kW base carries Gaussian peaks at 02:00 and 18:00 with amplitudes 480 and 300 kW and a weekly sinusoid of amplitude 60 kW. This deliberately stresses night charging. Net depot import is N = imports − exports. First solve for minimum bill, then prioritize minimum max(L + N) using a weight of one million SEK/kW. Reoptimize the bill with 33%, 67% and 100% of that reduction imposed as caps. Report Pearson r = cov(L,N)/(σL σN) and N at argmax L. The optimization targets the peak directly. Correlation is diagnostic.

January combined peak fell from 1,504 to 1,132 kW for 3,689 SEK more. The depot peak rose from 447 to 553 kW. July correlation remained positive at +0.349 even under the tightest cap. Validate with transformer measurements, voltage and phase constraints before drawing network conclusions.

## 2. What does coordination add beyond a shared meter?

[Microgrid research](https://doi.org/10.1109/ESARS-ITEC60450.2024.10819865) · [Dispatch and settlement](../engine/hub.py)

Fleets A and B have trucks 1–5 and 6–10 and base loads of 35 and 40 kW. A warehouse adds 55 kW, another 100 kW from 07:00 to 19:00 and 25 kW for the first 45 minutes of every two hours. It owns 250 kWp PV and a 500 kWh, 250 kW battery with 0.35 SEK/kWh discharge cost. Trucks charge only. Each standalone connection and the pooled connection have a 1 MW limit. The simultaneous independent net flows also fit below 1 MW in both weeks.

Compare three independent bills, their unchanged dispatch under one meter, and joint dispatch under one meter. Internal exchange = Δt Σₜ [Σᵢ max(Nᵢₜ,0) − max(Σᵢ Nᵢₜ,0)]. The proposed allocation Cᵢ = Cjoint × Csolo,i / Σ Csolo sums to the pooled bill. Different ownership or network charges could change the split.

July savings were 31 SEK from metering and another 1,332 SEK from dispatch. The 1,626 kWh internal flow includes battery supply. It cannot all be attributed to solar generation.

## 3. What flexibility can the trucks sustain?

[Flexibility research](https://doi.org/10.1016/j.ecmx.2025.101044) · [Activation LP](../engine/events.py)

Solve 24 Wednesday starts × six durations × two directions × two weeks = 576 independent calls. The reference is cost-optimal V1G with a 1 MW intertie. Maximize a constant q ≥ 0 subject to N′ₜ = Nₜ ± q throughout the call. Up reduces import, down increases it. Crossing from import to export permits a change larger than 1 MW while absolute flow stays within 1 MW. Fixed PV and no load shedding prevent artificial delivery.

Idle trucks may discharge during upward calls. Charging trucks can reduce to zero. Downward calls increase charging. This conservative policy avoids simultaneous charging and discharging. A 20-minute call splits the second interval into five and ten minutes, prorating the route debit. Energy must meet each departure target and return to the original per-truck trajectory eight hours after the rounded-up end. A second LP minimizes the recovery import peak at the delivered q. These are isolated envelopes, without activation stacking, frequency dynamics or market qualification.

## 4. Can a controller protect departure energy?

[Forecast control research](https://doi.org/10.1016/j.segan.2026.102381) · [Paired trials](../engine/forecast.py)

Seed 3107 generates 18 nights per week cycling through Tuesday–Saturday starts. Each trial runs 15:00–08:15 under a 400 kW import cap. Returns are delayed 0–16 quarter-hours, energy is 85–122% of nominal capped by usable charge, base load is 80–135% of nominal and PV is 65–110% of its historical estimate. Arrivals reveal actual energy deficits. Hourly replanning uses yesterday’s PV, nominal site load, current observations and known prices. Late trucks are expected no earlier than the next step. A buffered variant adds 40 kW to future load forecasts, targets completion an hour early and requests immediate charging in the final hour. Compare immediate charging and perfect foresight on the same draws.

Minimize energy, daily equivalent general peak fee and 100 SEK/kWh of missing energy. The planning price has a 0.001 SEK/kWh floor to prevent artificial imports during negative prices. Execution uses actual prices, proportionally clips requests at the cap and curtails surplus PV. Report realized bills excluding penalties and report service separately. A miss means >0.0001 kWh below the departure target. January rolling control missed 64 of 180 targets, averaging 7.17 kWh short per night across the fleet. Buffered control missed zero at 140 SEK more per night. This small, repeated sample cannot establish reliability on new routes.

## 5. How do route physics and battery condition affect discharge?

[Vehicle discharge](https://doi.org/10.3390/wevj15040153) · [Storage cycling](https://doi.org/10.3390/wevj13090166) · [Road and cycling models](../engine/hub.py)

For gross mass 18–24 t and speed 56–64 km/h, compute F = mg(Crr ± 0.015) + ½ρCdA v² in newtons with speed in m/s. Average equal uphill and downhill legs. Multiply positive force by 1/0.91 and negative force by 0.68. Daily battery kWh = mean adjusted force × km / 3600 + auxiliary kW × hours. January/July use Crr 0.0065/0.0055, density 1.32/1.20 kg/m³, auxiliaries 6/2 kW and CdA 6.5 m². Debit at departure and credit 3 kWp per roof while away using stationary tilted irradiance as a proxy.

Compare V1G, flat 0.40 SEK/kWh discharge cost and price 0.40 × τ × [1 + 2(1 − health)] with assumed health 85–100% and τ = 1.25 in January or 1 in July. Health affects price only. Equivalent full cycles sum absolute battery throughput including net route debits divided by twice each nominal capacity. The stress proxy sums squared contiguous discharge fractions weighted by τ/health. It is an ex-post diagnostic. No calendar fade, measured cell temperatures, capacity loss or lifetime prediction is implied.

Obtain measured mass, grade, speed, irradiance, charger and battery logs. Fit on one set of routes and test on unseen days. Use hardware tests to verify response time and repeated activation before claiming reserves.
